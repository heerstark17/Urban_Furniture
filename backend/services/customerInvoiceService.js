const { pool } = require("../config/db");
const model = require("../models/customerInvoiceModel");
const salesModel = require("../models/salesOrderModel");
const journalEntryModel = require("../models/journalEntryModel");
const journalEntryService = require("./journalEntryService");
const {
  parseId,
  parseDate,
  parseDecimal,
  optionalText,
  enumValue,
  requiredText,
  dateOnly,
} = require("../utils/validation");
const { badRequest, notFound, conflict } = require("../utils/httpError");

const STATUSES = ["draft", "confirmed", "paid", "cancelled"];

function normalizeInvoice(data = {}, actorId, existing = null) {
  const invoiceDate = parseDate(
    data.invoiceDate ?? existing?.invoice_date ?? new Date().toISOString().slice(0, 10),
    "Invoice date",
  );
  const dueDate = parseDate(
    data.dueDate === undefined ? (existing?.due_date ?? null) : data.dueDate,
    "Due date",
    { allowNull: true },
  );
  if (dueDate && dueDate < invoiceDate) {
    throw badRequest("Due date must be on or after invoice date");
  }

  return {
    invoiceNumber: requiredText(
      data.invoiceNumber ?? existing?.invoice_number,
      "Invoice number",
      { maxLength: 50 },
    ),
    soId: existing?.so_id ?? parseId(data.soId, "Sales order"),
    customerId: parseId(data.customerId ?? existing?.customer_id, "Customer", { required: true }),
    invoiceDate,
    dueDate,
    reference: data.reference === undefined
      ? (existing?.reference ?? null)
      : optionalText(data.reference, { maxLength: 100 }),
    status: enumValue(data.status ?? existing?.status, "Status", STATUSES, { fallback: "draft" }),
    createdBy: parseId(existing?.created_by ?? actorId, "Created by", { required: true }),
  };
}

function normalizeLine(data = {}) {
  return {
    salesOrderLineId: parseId(data.salesOrderLineId, "Sales order line"),
    productId: parseId(data.productId, "Product", { required: true }),
    analyticAccountId: parseId(data.analyticAccountId, "Analytic account"),
    accountId: parseId(data.accountId, "Account", { required: true }),
    taxId: parseId(data.taxId, "Tax"),
    quantity: parseDecimal(data.quantity, "Quantity", { min: 0.000001, decimals: 3 }),
    unitPrice: parseDecimal(data.unitPrice, "Unit price", { min: 0 }),
    taxRate: 0,
  };
}

async function validateInvoice(data, db = pool) {
  if (!(await model.activeCustomer(data.customerId, db))) {
    throw notFound("Customer not found, inactive, or not a customer");
  }
  if (data.createdBy && !(await model.activeUser(data.createdBy, db))) {
    throw notFound("Created by user not found or inactive");
  }
  if (data.soId) {
    const order = await salesModel.getById(data.soId, db);
    if (!order) throw notFound("Sales order not found");
    if (String(order.customer_id) !== String(data.customerId)) {
      throw badRequest("Invoice customer must match the sales order customer");
    }
  }
}

async function validateLine(data) {
  if (!(await model.activeProduct(data.productId))) throw notFound("Product not found or inactive");
  const account = await model.activeAccount(data.accountId);
  if (!account) throw notFound("Account not found or inactive");
  if (account.account_type !== "income") {
    throw badRequest("Customer invoice line account must be an income account");
  }
  if (data.analyticAccountId && !(await model.activeAnalytic(data.analyticAccountId))) {
    throw notFound("Analytic account not found or inactive");
  }
  if (data.taxId) {
    const tax = await model.activeTax(data.taxId);
    if (!tax) throw notFound("Tax not found or inactive");
    data.taxRate = Number(tax.rate);
  }
}

function transition(existing, next) {
  if (existing === next) return;
  if (existing === "draft" && ["confirmed", "cancelled"].includes(next)) return;
  if (existing === "confirmed" && ["paid", "cancelled"].includes(next)) return;
  throw conflict(`Invalid invoice status transition from ${existing} to ${next}`);
}

async function getInvoices(contactId) {
  return model.getAll(contactId);
}

async function getInvoice(invoiceId, contactId) {
  const item = contactId
    ? await model.getByIdForContact(invoiceId, contactId)
    : await model.getById(invoiceId);
  if (!item) throw notFound("Customer invoice not found", { code: "INVOICE_NOT_FOUND" });
  return item;
}

async function getInvoiceForPdf(invoiceId, contactId) {
  const item = contactId
    ? await model.getForPdfForContact(invoiceId, contactId)
    : await model.getForPdf(invoiceId);
  if (!item) throw notFound("Customer invoice not found", { code: "INVOICE_NOT_FOUND" });
  return item;
}

async function createInvoice(data, actorId) {
  const invoiceData = normalizeInvoice(data, actorId);
  if (invoiceData.status !== "draft") {
    throw badRequest("Customer invoices must be created as draft");
  }
  await validateInvoice(invoiceData);
  return model.create(invoiceData);
}

async function updateInvoice(invoiceId, data, actorId) {
  const existing = await getInvoice(invoiceId);
  const invoiceData = normalizeInvoice(data, actorId, existing);
  await validateInvoice(invoiceData);
  transition(existing.status, invoiceData.status);

  if (invoiceData.status === "paid" && existing.status !== "paid") {
    throw conflict("Invoices can only be marked as paid by posting a payment");
  }

  if (existing.status === "draft" && invoiceData.status === "confirmed") {
    return confirmInvoice(invoiceId, invoiceData);
  }

  if (invoiceData.status === "cancelled" && existing.status === "confirmed") {
    const entry = await journalEntryModel.getBySource("invoice", invoiceId);
    if (entry) {
      throw conflict("Confirmed invoices with a posted journal entry cannot be cancelled");
    }
  }

  if (existing.status !== "draft") {
    if (String(existing.customer_id) !== String(invoiceData.customerId)
      || dateOnly(existing.invoice_date) !== invoiceData.invoiceDate) {
      throw conflict("Confirmed, paid, or cancelled invoices cannot change customer or invoice date");
    }
  }

  return model.update(invoiceId, invoiceData);
}

async function confirmInvoice(invoiceId, data) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const invoice = await model.getForUpdate(invoiceId, client);
    if (!invoice) throw notFound("Customer invoice not found", 404);
    if (invoice.status === "cancelled") throw conflict("Cancelled invoices cannot be confirmed");
    if (invoice.status !== "draft") throw conflict("Only draft invoices can be confirmed");
    if (await journalEntryModel.getBySource("invoice", invoiceId, client)) {
      throw conflict("Customer invoice already has a journal entry");
    }

    await validateInvoice(data, client);
    const lines = await model.getLines(invoiceId, client);
    if (!lines.length) throw badRequest("Customer invoice must have at least one line before confirmation");

    const salesJournal = (await client.query(
      `SELECT j.id, j.default_account_id
       FROM journals j
       JOIN chart_of_accounts a ON a.id = j.default_account_id
       WHERE j.journal_type = 'sales' AND j.is_active = true AND a.is_active = true
       ORDER BY j.id LIMIT 1`,
    )).rows[0];
    if (!salesJournal) {
      throw notFound("An active Sales Journal with an active default account is required");
    }

    const incomeTotals = new Map();
    const taxTotals = new Map();
    for (const line of lines) {
      const incomeAccount = await client.query(
        "SELECT id, account_type, is_active FROM chart_of_accounts WHERE id = $1",
        [line.account_id],
      );
      if (!incomeAccount.rows[0] || !incomeAccount.rows[0].is_active) {
        throw notFound("Invoice line account not found or inactive");
      }
      if (incomeAccount.rows[0].account_type !== "income") {
        throw badRequest("Customer invoice line account must be an income account");
      }
      if (line.analytic_account_id
        && !(await model.activeAnalytic(line.analytic_account_id, client))) {
        throw notFound("Invoice line analytic account not found or inactive");
      }

      const incomeKey = `${line.account_id}:${line.analytic_account_id || ""}`;
      incomeTotals.set(incomeKey, {
        accountId: line.account_id,
        analyticAccountId: line.analytic_account_id,
        amount: Number(incomeTotals.get(incomeKey)?.amount || 0) + Number(line.line_subtotal),
      });

      let tax = null;
      if (line.tax_id) {
        tax = await model.activeTax(line.tax_id, client);
        if (!tax) throw notFound("Invoice line tax configuration or sales tax account is inactive");
      }
      if (Number(line.tax_amount) > 0) {
        if (!tax) throw badRequest("Invoice line tax amount requires a tax configuration");
        taxTotals.set(tax.sales_tax_account_id, {
          accountId: tax.sales_tax_account_id,
          amount: Number(taxTotals.get(tax.sales_tax_account_id)?.amount || 0) + Number(line.tax_amount),
        });
      }
    }

    const refreshedInvoice = await model.refreshTotals(invoiceId, client);
    if (Number(refreshedInvoice.grand_total) <= 0) {
      throw badRequest("Customer invoice total must be greater than zero before confirmation");
    }

    const entryData = {
      entryNumber: `INV-${invoice.id}`,
      journalId: salesJournal.id,
      accountingDate: String(data.invoiceDate),
      reference: data.reference || invoice.invoice_number,
      sourceType: "invoice",
      sourceId: invoice.id,
      status: "posted",
      createdBy: data.createdBy,
    };
    await journalEntryService.validateEntry(entryData, client);
    const entry = await journalEntryModel.create(entryData, client);

    const debitLine = {
      accountId: salesJournal.default_account_id,
      partnerId: data.customerId,
      analyticAccountId: null,
      description: `Invoice ${invoice.invoice_number}`,
      debit: Number(refreshedInvoice.grand_total),
      credit: 0,
    };
    await journalEntryService.validateLine(debitLine, client);
    await journalEntryModel.createLine(entry.id, debitLine, client);

    for (const income of incomeTotals.values()) {
      const creditLine = {
        accountId: income.accountId,
        partnerId: data.customerId,
        analyticAccountId: income.analyticAccountId,
        description: `Invoice ${invoice.invoice_number}`,
        debit: 0,
        credit: income.amount,
      };
      await journalEntryService.validateLine(creditLine, client);
      await journalEntryModel.createLine(entry.id, creditLine, client);
    }

    for (const tax of taxTotals.values()) {
      const taxLine = {
        accountId: tax.accountId,
        partnerId: data.customerId,
        analyticAccountId: null,
        description: `Tax for invoice ${invoice.invoice_number}`,
        debit: 0,
        credit: tax.amount,
      };
      await journalEntryService.validateLine(taxLine, client);
      await journalEntryModel.createLine(entry.id, taxLine, client);
    }

    await journalEntryService.assertBalanced(entry.id, client);

    const confirmedInvoice = await model.update(invoiceId, { ...data, status: "confirmed" }, client);
    await client.query("COMMIT");
    return confirmedInvoice;
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505" && error.constraint === "journal_entries_entry_number_key") {
      error.code = undefined;
      error.statusCode = 409;
      error.message = "A journal entry already uses the generated invoice entry number";
    }
    throw error;
  } finally {
    client.release();
  }
}

async function deleteInvoice(invoiceId) {
  const item = await getInvoice(invoiceId);
  if (item.status !== "draft") throw conflict("Only draft invoices can be deleted");
  return model.remove(invoiceId);
}

async function editableInvoice(invoiceId) {
  const invoice = await getInvoice(invoiceId);
  if (invoice.status !== "draft") {
    throw conflict("Lines can only be changed on draft invoices");
  }
  return invoice;
}

async function getLines(invoiceId, contactId) {
  await getInvoice(invoiceId, contactId);
  return model.getLines(invoiceId);
}

async function getLine(invoiceId, lineId, contactId) {
  await getInvoice(invoiceId, contactId);
  const line = await model.getLine(invoiceId, lineId);
  if (!line) throw notFound("Invoice line not found for this invoice");
  return line;
}

async function createLine(invoiceId, data) {
  await editableInvoice(invoiceId);
  const lineData = normalizeLine(data);
  await validateLine(lineData);
  const line = await model.createLine(invoiceId, lineData);
  await model.refreshTotals(invoiceId);
  return line;
}

async function updateLine(invoiceId, lineId, data) {
  await editableInvoice(invoiceId);
  const existing = await getLine(invoiceId, lineId);
  const lineData = normalizeLine({
    salesOrderLineId: data.salesOrderLineId === undefined
      ? existing.sales_order_line_id
      : data.salesOrderLineId,
    productId: data.productId ?? existing.product_id,
    analyticAccountId: data.analyticAccountId === undefined ? existing.analytic_account_id : data.analyticAccountId,
    accountId: data.accountId ?? existing.account_id,
    taxId: data.taxId === undefined ? existing.tax_id : data.taxId,
    quantity: data.quantity ?? existing.quantity,
    unitPrice: data.unitPrice ?? existing.unit_price,
  });
  await validateLine(lineData);
  const line = await model.updateLine(invoiceId, lineId, lineData);
  await model.refreshTotals(invoiceId);
  return line;
}

async function deleteLine(invoiceId, lineId) {
  await editableInvoice(invoiceId);
  await getLine(invoiceId, lineId);
  const line = await model.removeLine(invoiceId, lineId);
  await model.refreshTotals(invoiceId);
  return line;
}

async function createFromSalesOrder(orderId, actorId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const order = await salesModel.getById(orderId, client);
    if (!order) throw notFound("Sales order not found");
    if (order.status !== "confirmed") {
      throw badRequest("Only confirmed sales orders can be converted to an invoice");
    }
    const existing = await client.query("SELECT id FROM customer_invoices WHERE so_id = $1", [orderId]);
    if (existing.rows[0]) throw conflict("Sales order already has an invoice");

    const lines = (await client.query(
      "SELECT * FROM sales_order_lines WHERE sales_order_id = $1 ORDER BY id",
      [orderId],
    )).rows;
    if (!lines.length) throw badRequest("Sales order must have at least one line before invoicing");

    for (const line of lines) {
      if (!line.account_id) {
        throw badRequest("Sales order line requires an income account before invoicing");
      }
      const account = await client.query(
        "SELECT account_type, is_active FROM chart_of_accounts WHERE id = $1",
        [line.account_id],
      );
      if (!account.rows[0] || !account.rows[0].is_active || account.rows[0].account_type !== "income") {
        throw badRequest("Sales order line account must be an active income account");
      }
    }

    const invoice = (await client.query(
      `INSERT INTO customer_invoices
        (invoice_number, so_id, customer_id, invoice_date, reference, status, subtotal, tax_total, grand_total, created_by)
       VALUES ($1, $2, $3, CURRENT_DATE, $4, 'draft', 0, 0, 0, $5) RETURNING *`,
      [`INV-SO-${order.id}`, order.id, order.customer_id, order.so_number, actorId],
    )).rows[0];

    for (const line of lines) {
      await client.query(
        `INSERT INTO customer_invoice_lines
          (invoice_id, sales_order_line_id, product_id, analytic_account_id, account_id,
           tax_id, tax_rate, quantity, unit_price)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          invoice.id,
          line.id,
          line.product_id,
          line.analytic_account_id,
          line.account_id,
          line.tax_id,
          line.tax_rate,
          line.quantity,
          line.unit_price,
        ],
      );
    }

    await model.refreshTotals(invoice.id, client);
    const result = await model.getById(invoice.id, client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  getInvoices,
  getInvoice,
  getInvoiceForPdf,
  createInvoice,
  updateInvoice,
  deleteInvoice,
  getLines,
  getLine,
  createLine,
  updateLine,
  deleteLine,
  createFromSalesOrder,
};
