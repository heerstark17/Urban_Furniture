const { pool } = require("../config/db");
const model = require("../models/vendorBillModel");
const purchaseModel = require("../models/purchaseOrderModel");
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

function normalizeBill(data = {}, actorId, existing = null) {
  const billDate = parseDate(
    data.billDate ?? existing?.bill_date ?? new Date().toISOString().slice(0, 10),
    "Bill date",
  );
  const dueDate = parseDate(
    data.dueDate === undefined ? (existing?.due_date ?? null) : data.dueDate,
    "Due date",
    { allowNull: true },
  );
  if (dueDate && dueDate < billDate) {
    throw badRequest("Due date must be on or after bill date");
  }

  return {
    billNumber: requiredText(data.billNumber ?? existing?.bill_number, "Vendor bill number", { maxLength: 50 }),
    poId: existing?.po_id ?? parseId(data.poId, "Purchase order"),
    vendorId: parseId(data.vendorId ?? existing?.vendor_id, "Vendor", { required: true }),
    billDate,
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
    purchaseOrderLineId: parseId(data.purchaseOrderLineId, "Purchase order line"),
    productId: parseId(data.productId, "Product", { required: true }),
    analyticAccountId: parseId(data.analyticAccountId, "Analytic account"),
    accountId: parseId(data.accountId, "Account", { required: true }),
    taxId: parseId(data.taxId, "Tax"),
    quantity: parseDecimal(data.quantity, "Quantity", { min: 0.000001, decimals: 3 }),
    unitPrice: parseDecimal(data.unitPrice, "Unit price", { min: 0 }),
    taxRate: 0,
  };
}

async function validateBill(data, db = pool) {
  if (!(await model.activeVendor(data.vendorId, db))) {
    throw notFound("Vendor not found, inactive, or not a vendor");
  }
  if (data.createdBy && !(await model.activeUser(data.createdBy, db))) {
    throw notFound("Created by user not found or inactive");
  }
  if (data.poId) {
    const order = await purchaseModel.getById(data.poId, db);
    if (!order) throw notFound("Purchase order not found");
    if (String(order.vendor_id) !== String(data.vendorId)) {
      throw badRequest("Purchase order vendor must match the vendor bill vendor");
    }
    if (!["confirmed", "cancelled"].includes(order.status)) {
      throw badRequest("Only confirmed purchase orders can be linked to a vendor bill");
    }
  }
}

async function validateLine(data, bill) {
  if (!(await model.activeProduct(data.productId))) throw notFound("Product not found or inactive");
  const account = await model.activeAccount(data.accountId);
  if (!account) throw notFound("Account not found or inactive");
  if (!["expense", "asset"].includes(account.account_type)) {
    throw badRequest("Vendor bill line account must be an expense or asset account");
  }
  if (data.analyticAccountId && !(await model.activeAnalytic(data.analyticAccountId))) {
    throw notFound("Analytic account not found or inactive");
  }
  if (data.taxId) {
    const tax = await model.activeTax(data.taxId);
    if (!tax) throw notFound("Tax not found or inactive");
    data.taxRate = Number(tax.rate);
  }
  if (data.purchaseOrderLineId) {
    if (!bill.po_id) {
      throw badRequest("Purchase order line can only be used on a bill linked to a purchase order");
    }
    const sourceLine = await purchaseModel.getLine(bill.po_id, data.purchaseOrderLineId);
    if (!sourceLine) {
      throw badRequest("Purchase order line does not belong to this bill's purchase order");
    }
  }
}

function transition(existing, next) {
  if (existing === next) return;
  if (existing === "draft" && ["confirmed", "cancelled"].includes(next)) return;
  if (existing === "confirmed" && ["paid", "cancelled"].includes(next)) return;
  throw conflict(`Invalid vendor bill status transition from ${existing} to ${next}`);
}

async function getVendorBills(contactId) {
  return model.getAll(contactId);
}

async function getVendorBill(billId, contactId) {
  const item = contactId
    ? await model.getByIdForContact(billId, contactId)
    : await model.getById(billId);
  if (!item) throw notFound("Vendor bill not found", { code: "VENDOR_BILL_NOT_FOUND" });
  return item;
}

async function getVendorBillForPdf(billId, contactId) {
  const item = contactId
    ? await model.getForPdfForContact(billId, contactId)
    : await model.getForPdf(billId);
  if (!item) throw notFound("Vendor bill not found", { code: "VENDOR_BILL_NOT_FOUND" });
  return item;
}

async function createVendorBill(data, actorId) {
  const billData = normalizeBill(data, actorId);
  if (billData.status !== "draft") throw badRequest("Vendor bills must be created as draft");
  await validateBill(billData);
  return model.create(billData);
}

async function updateVendorBill(billId, data, actorId) {
  const existing = await getVendorBill(billId);
  const billData = normalizeBill(data, actorId, existing);
  await validateBill(billData);
  transition(existing.status, billData.status);

  if (billData.status === "paid" && existing.status !== "paid") {
    throw conflict("Vendor bills can only be marked as paid by posting a payment");
  }

  if (existing.status === "draft" && billData.status === "confirmed") {
    return confirmVendorBill(billId, billData);
  }

  if (billData.status === "cancelled" && existing.status === "confirmed") {
    const entry = await journalEntryModel.getBySource("bill", billId);
    if (entry) {
      throw conflict("Confirmed vendor bills with a posted journal entry cannot be cancelled");
    }
  }

  if (existing.status !== "draft") {
    if (String(existing.vendor_id) !== String(billData.vendorId)
      || dateOnly(existing.bill_date) !== billData.billDate) {
      throw conflict("Confirmed, paid, or cancelled vendor bills cannot change vendor or bill date");
    }
  }

  return model.update(billId, billData);
}

async function confirmVendorBill(billId, data) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const bill = await model.getForUpdate(billId, client);
    if (!bill) throw notFound("Vendor bill not found", 404);
    if (bill.status === "cancelled") throw conflict("Cancelled vendor bills cannot be confirmed");
    if (bill.status !== "draft") throw conflict("Only draft vendor bills can be confirmed");
    if (await journalEntryModel.getBySource("bill", billId, client)) {
      throw conflict("Vendor bill already has a journal entry");
    }

    await validateBill(data, client);
    const lines = await model.getLines(billId, client);
    if (!lines.length) throw badRequest("Vendor bill must have at least one line before confirmation");

    const purchaseJournal = (await client.query(
      `SELECT j.id, j.default_account_id
       FROM journals j
       JOIN chart_of_accounts a ON a.id = j.default_account_id
       WHERE j.journal_type = 'purchase' AND j.is_active = true AND a.is_active = true
       ORDER BY j.id LIMIT 1`,
    )).rows[0];
    if (!purchaseJournal) {
      throw notFound("An active Purchase Journal with an active default account is required");
    }

    const expenseTotals = new Map();
    const taxTotals = new Map();
    for (const line of lines) {
      const account = await client.query(
        "SELECT id, account_type, is_active FROM chart_of_accounts WHERE id = $1",
        [line.account_id],
      );
      if (!account.rows[0] || !account.rows[0].is_active) {
        throw notFound("Vendor bill line account not found or inactive");
      }
      if (!["expense", "asset"].includes(account.rows[0].account_type)) {
        throw badRequest("Vendor bill line account must be an expense or asset account");
      }
      if (line.analytic_account_id
        && !(await model.activeAnalytic(line.analytic_account_id, client))) {
        throw notFound("Vendor bill line analytic account not found or inactive");
      }

      const expenseKey = `${line.account_id}:${line.analytic_account_id || ""}`;
      expenseTotals.set(expenseKey, {
        accountId: line.account_id,
        analyticAccountId: line.analytic_account_id,
        amount: Number(expenseTotals.get(expenseKey)?.amount || 0) + Number(line.line_subtotal),
      });

      let tax = null;
      if (line.tax_id) {
        tax = await model.activeTax(line.tax_id, client);
        if (!tax) throw notFound("Vendor bill line tax configuration or purchase tax account is inactive");
      }
      if (Number(line.tax_amount) > 0) {
        if (!tax) throw badRequest("Vendor bill line tax amount requires a tax configuration");
        taxTotals.set(tax.purchase_tax_account_id, {
          accountId: tax.purchase_tax_account_id,
          amount: Number(taxTotals.get(tax.purchase_tax_account_id)?.amount || 0) + Number(line.tax_amount),
        });
      }
    }

    const refreshedBill = await model.refreshTotals(billId, client);
    if (Number(refreshedBill.grand_total) <= 0) {
      throw badRequest("Vendor bill total must be greater than zero before confirmation");
    }

    const entryData = {
      entryNumber: `BILL-${bill.id}`,
      journalId: purchaseJournal.id,
      accountingDate: String(data.billDate),
      reference: data.reference || bill.bill_number,
      sourceType: "bill",
      sourceId: bill.id,
      status: "posted",
      createdBy: data.createdBy,
    };
    await journalEntryService.validateEntry(entryData, client);
    const entry = await journalEntryModel.create(entryData, client);

    for (const expense of expenseTotals.values()) {
      const debitLine = {
        accountId: expense.accountId,
        partnerId: data.vendorId,
        analyticAccountId: expense.analyticAccountId,
        description: `Vendor bill ${bill.bill_number}`,
        debit: expense.amount,
        credit: 0,
      };
      await journalEntryService.validateLine(debitLine, client);
      await journalEntryModel.createLine(entry.id, debitLine, client);
    }

    for (const tax of taxTotals.values()) {
      const taxLine = {
        accountId: tax.accountId,
        partnerId: data.vendorId,
        analyticAccountId: null,
        description: `Tax for vendor bill ${bill.bill_number}`,
        debit: tax.amount,
        credit: 0,
      };
      await journalEntryService.validateLine(taxLine, client);
      await journalEntryModel.createLine(entry.id, taxLine, client);
    }

    const payableLine = {
      accountId: purchaseJournal.default_account_id,
      partnerId: data.vendorId,
      analyticAccountId: null,
      description: `Vendor bill ${bill.bill_number}`,
      debit: 0,
      credit: Number(refreshedBill.grand_total),
    };
    await journalEntryService.validateLine(payableLine, client);
    await journalEntryModel.createLine(entry.id, payableLine, client);
    await journalEntryService.assertBalanced(entry.id, client);

    const confirmedBill = await model.update(billId, { ...data, status: "confirmed" }, client);
    await client.query("COMMIT");
    return confirmedBill;
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505" && error.constraint === "journal_entries_entry_number_key") {
      error.code = undefined;
      error.statusCode = 409;
      error.message = "A journal entry already uses the generated vendor bill entry number";
    }
    throw error;
  } finally {
    client.release();
  }
}

async function deleteVendorBill(billId) {
  const item = await getVendorBill(billId);
  if (item.status !== "draft") throw conflict("Only draft vendor bills can be deleted");
  return model.remove(billId);
}

async function editableBill(billId) {
  const bill = await getVendorBill(billId);
  if (bill.status !== "draft") {
    throw conflict("Lines can only be changed on draft vendor bills");
  }
  return bill;
}

async function getLines(billId, contactId) {
  await getVendorBill(billId, contactId);
  return model.getLines(billId);
}

async function getLine(billId, lineId, contactId) {
  await getVendorBill(billId, contactId);
  const line = await model.getLine(billId, lineId);
  if (!line) throw notFound("Vendor bill line not found for this vendor bill");
  return line;
}

async function createLine(billId, data) {
  const bill = await editableBill(billId);
  const lineData = normalizeLine(data);
  await validateLine(lineData, bill);
  const line = await model.createLine(billId, lineData);
  await model.refreshTotals(billId);
  return line;
}

async function updateLine(billId, lineId, data) {
  const bill = await editableBill(billId);
  const existing = await getLine(billId, lineId);
  const lineData = normalizeLine({
    purchaseOrderLineId: data.purchaseOrderLineId === undefined
      ? existing.purchase_order_line_id
      : data.purchaseOrderLineId,
    productId: data.productId ?? existing.product_id,
    analyticAccountId: data.analyticAccountId === undefined ? existing.analytic_account_id : data.analyticAccountId,
    accountId: data.accountId ?? existing.account_id,
    taxId: data.taxId === undefined ? existing.tax_id : data.taxId,
    quantity: data.quantity ?? existing.quantity,
    unitPrice: data.unitPrice ?? existing.unit_price,
  });
  await validateLine(lineData, bill);
  const line = await model.updateLine(billId, lineId, lineData);
  await model.refreshTotals(billId);
  return line;
}

async function deleteLine(billId, lineId) {
  await editableBill(billId);
  await getLine(billId, lineId);
  const line = await model.removeLine(billId, lineId);
  await model.refreshTotals(billId);
  return line;
}

async function createFromPurchaseOrder(orderId, actorId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const order = await purchaseModel.getForUpdate(orderId, client);
    if (!order) throw notFound("Purchase order not found");
    if (order.status !== "confirmed") {
      throw badRequest("Only confirmed purchase orders can be converted to a vendor bill");
    }
    const existing = await client.query("SELECT id FROM vendor_bills WHERE po_id = $1", [orderId]);
    if (existing.rows[0]) throw conflict("Purchase order already has a vendor bill");

    const lines = (await client.query(
      "SELECT * FROM purchase_order_lines WHERE purchase_order_id = $1 ORDER BY id",
      [orderId],
    )).rows;
    if (!lines.length) throw badRequest("Purchase order must have at least one line before billing");

    for (const line of lines) {
      if (!line.account_id) {
        throw badRequest("Purchase order line requires an expense or asset account before billing");
      }
      const account = await client.query(
        "SELECT account_type, is_active FROM chart_of_accounts WHERE id = $1",
        [line.account_id],
      );
      if (!account.rows[0] || !account.rows[0].is_active
        || !["expense", "asset"].includes(account.rows[0].account_type)) {
        throw badRequest("Purchase order line account must be an active expense or asset account");
      }
    }

    const bill = (await client.query(
      `INSERT INTO vendor_bills
        (bill_number, po_id, vendor_id, bill_date, reference, status, subtotal, tax_total, grand_total, created_by)
       VALUES ($1, $2, $3, CURRENT_DATE, $4, 'draft', 0, 0, 0, $5) RETURNING *`,
      [`BILL-PO-${order.id}`, order.id, order.vendor_id, order.po_number, actorId],
    )).rows[0];

    for (const line of lines) {
      await client.query(
        `INSERT INTO vendor_bill_lines
          (bill_id, purchase_order_line_id, product_id, analytic_account_id, account_id,
           tax_id, tax_rate, quantity, unit_price)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          bill.id,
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

    await model.refreshTotals(bill.id, client);
    const result = await model.getById(bill.id, client);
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
  getVendorBills,
  getVendorBill,
  getVendorBillForPdf,
  createVendorBill,
  updateVendorBill,
  deleteVendorBill,
  getLines,
  getLine,
  createLine,
  updateLine,
  deleteLine,
  createFromPurchaseOrder,
};
