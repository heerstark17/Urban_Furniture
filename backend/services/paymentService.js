const { pool, withTransaction } = require("../config/db");
const { parseId, parseDate, parseDecimal } = require("../utils/validation");
const model = require("../models/paymentModel");
const invoiceModel = require("../models/customerInvoiceModel");
const billModel = require("../models/vendorBillModel");
const journalEntryModel = require("../models/journalEntryModel");
const journalEntryService = require("./journalEntryService");

const STATUSES = ["draft", "posted", "cancelled"];
const METHODS = ["cash", "bank"];

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

function id(value, label, required = false) {
  return parseId(value, label, { required });
}

function amount(value) {
  return parseDecimal(value, "Payment amount", { min: 0.01, max: 999999999999.99 });
}

function normalizePayment(data = {}, actorId) {
  const invoiceId = id(data.invoiceId, "Invoice");
  const billId = id(data.billId, "Vendor bill");

  if ((invoiceId && billId) || (!invoiceId && !billId)) {
    fail("Provide exactly one of invoiceId or billId");
  }

  if (typeof data.paymentNumber !== "string" || !data.paymentNumber.trim()) {
    fail("Payment number is required");
  }

  const status = String(data.status ?? "posted").toLowerCase();
  if (!STATUSES.includes(status)) {
    fail("Status must be draft, posted, or cancelled");
  }

  const method = String(data.method ?? "").toLowerCase();
  if (!METHODS.includes(method)) {
    fail("Method must be cash or bank");
  }

  return {
    paymentNumber: data.paymentNumber.trim(),
    customerId: id(data.customerId, "Customer"),
    invoiceId,
    vendorId: id(data.vendorId, "Vendor"),
    billId,
    paymentDate: parseDate(
      data.paymentDate ?? new Date().toISOString().slice(0, 10),
      "Payment date",
    ),
    direction: String(data.direction ?? "").toLowerCase(),
    method,
    amount: amount(data.amount),
    reference:
      data.reference == null ? null : String(data.reference).trim() || null,
    status,
    createdBy: id(actorId, "Created by", true),
  };
}

async function validatePayment(data, excludePaymentId, db) {
  if (data.createdBy && !(await model.activeUser(data.createdBy, db))) {
    fail("Created by user not found or inactive");
  }

  if (data.invoiceId) {
    data.direction = data.direction || "in";
    if (data.direction !== "in") {
      fail("Customer invoice payments must use direction 'in'");
    }

    const invoice = await model.getInvoiceForUpdate(data.invoiceId, db);
    if (!invoice) fail("Customer invoice not found", 404);
    if (invoice.status === "cancelled") fail("Cancelled customer invoices cannot receive payments");
    if (invoice.status !== "confirmed") fail("Only confirmed customer invoices can receive payments");
    data.customerId = data.customerId ?? invoice.customer_id;
    if (String(invoice.customer_id) !== String(data.customerId)) {
      fail("Payment customer must match the invoice customer");
    }

    const paidTotal = Number(
      await model.getPostedTotalForInvoice(data.invoiceId, excludePaymentId, db),
    );
    const outstanding = Math.round(Number(invoice.grand_total) * 100) - Math.round(paidTotal * 100);
    if (outstanding <= 0) fail("Customer invoice has no outstanding amount");
    if (Math.round(data.amount * 100) > outstanding) {
      fail("Payment amount cannot exceed the invoice outstanding amount");
    }
    return;
  }

  if (data.direction && data.direction !== "out") {
    fail("Vendor bill payments must use direction 'out'");
  }
  data.direction = "out";

  const bill = await model.getBillForUpdate(data.billId, db);
  if (!bill) fail("Vendor bill not found", 404);
  if (bill.status === "cancelled") fail("Cancelled vendor bills cannot receive payments");
  if (bill.status !== "confirmed") fail("Only confirmed vendor bills can receive payments");
  data.vendorId = data.vendorId ?? bill.vendor_id;
  if (String(bill.vendor_id) !== String(data.vendorId)) {
    fail("Payment vendor must match the vendor bill vendor");
  }

  const paidTotal = Number(
    await model.getPostedTotalForBill(data.billId, excludePaymentId, db),
  );
  const outstanding = Math.round(Number(bill.grand_total) * 100) - Math.round(paidTotal * 100);
  if (outstanding <= 0) fail("Vendor bill has no outstanding amount");
  if (Math.round(data.amount * 100) > outstanding) {
    fail("Payment amount cannot exceed the vendor bill outstanding amount");
  }
}

async function getPayments(contactId) {
  return contactId ? model.getAllForContact(contactId) : model.getAll();
}

async function getPayment(paymentId, contactId) {
  const payment = contactId ? await model.getByIdForContact(paymentId, contactId) : await model.getById(paymentId);
  if (!payment) fail("Payment not found", 404);
  return payment;
}

async function createPayment(data, actorId, actor = null) {
  data = normalizePayment(data, actorId);

  if (actor?.role === "contact") {
    const contactId = id(actor.contact_id, "Contact", true);
    data.status = "posted";
    if (data.invoiceId) {
      data.direction = "in";
      data.customerId = contactId;
      data.vendorId = null;
    } else {
      data.direction = "out";
      data.vendorId = contactId;
      data.customerId = null;
    }
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await validatePayment(data, null, client);
    const payment = await model.create(data, client);
    if (isPostedPayment(data)) {
      await createPaymentJournalEntry(payment, data, client);
      await syncDocumentSettlement(data, client);
    }
    await client.query("COMMIT");
    return payment;
  } catch (error) {
    await client.query("ROLLBACK");
    translateJournalEntryConflict(error);
    throw error;
  } finally {
    client.release();
  }
}

async function updatePayment(paymentId, data, actorId) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const existing = await model.getForUpdate(paymentId, client);
    if (!existing) fail("Payment not found", 404);
    if (isPostedPayment(existing)) {
      fail("Posted payments cannot be modified", 409);
    }

    let invoiceId = data.invoiceId === undefined ? existing.invoice_id : data.invoiceId;
    let billId = data.billId === undefined ? existing.bill_id : data.billId;
    if (data.invoiceId !== undefined && data.billId === undefined) billId = null;
    if (data.billId !== undefined && data.invoiceId === undefined) invoiceId = null;

    data = normalizePayment({
      paymentNumber: data.paymentNumber ?? existing.payment_number,
      invoiceId,
      billId,
      customerId: data.customerId ?? (invoiceId ? existing.customer_id : null),
      vendorId: data.vendorId ?? (billId ? existing.vendor_id : null),
      paymentDate: data.paymentDate ?? existing.payment_date,
      direction: data.direction ?? existing.direction,
      method: data.method ?? existing.method,
      amount: data.amount ?? existing.amount,
      reference: data.reference === undefined ? existing.reference : data.reference,
      status: data.status ?? existing.status,
      createdBy: existing.created_by ?? actorId,
    }, existing.created_by ?? actorId);

    await validatePayment(data, existing.id, client);
    const payment = await model.update(paymentId, data, client);
    if (isPostedPayment(data)) {
      if (await journalEntryModel.getBySource("payment", payment.id, client)) {
        fail("Payment already has a journal entry", 409);
      }
      await createPaymentJournalEntry(payment, data, client);
      await syncDocumentSettlement(data, client);
    }
    await client.query("COMMIT");
    return payment;
  } catch (error) {
    await client.query("ROLLBACK");
    translateJournalEntryConflict(error);
    throw error;
  } finally {
    client.release();
  }
}

function isPostedPayment(data) {
  return data.status === "posted" && (
    (data.invoiceId ?? data.invoice_id) != null ||
    (data.billId ?? data.bill_id) != null
  );
}

/**
 * Keep the settled document in sync with the sum of its posted payments so the
 * invoice/bill reflects a paid amount and flips to the paid status once fully
 * settled. Runs inside the payment transaction.
 */
async function syncDocumentSettlement(data, client) {
  if (data.invoiceId) {
    const paidTotal = await model.getPostedTotalForInvoice(data.invoiceId, null, client);
    await invoiceModel.updatePaidAmount(data.invoiceId, paidTotal, client);
    return;
  }

  const paidTotal = await model.getPostedTotalForBill(data.billId, null, client);
  await billModel.updatePaidAmount(data.billId, paidTotal, client);
}

function translateJournalEntryConflict(error) {
  if (error.code === "23505" && error.constraint === "journal_entries_entry_number_key") {
    error.code = undefined;
    error.statusCode = 409;
    error.message = "A journal entry already uses the generated payment entry number";
  }
}

async function createPaymentJournalEntry(payment, data, client) {
  if (await journalEntryModel.getBySource("payment", payment.id, client)) {
    fail("Payment already has a journal entry", 409);
  }
  const paymentJournal = (await client.query(
    `SELECT j.id, j.default_account_id
     FROM journals j
     JOIN chart_of_accounts a ON a.id = j.default_account_id
     WHERE j.journal_type = $1 AND j.is_active = true AND a.is_active = true
     ORDER BY j.id LIMIT 1`,
    [data.method],
  )).rows[0];
  if (!paymentJournal) fail(`An active ${data.method} journal with an active default account is required`, 404);

  const counterpartJournalType = data.direction === "in" ? "sales" : "purchase";
  const counterpartJournal = (await client.query(
    `SELECT j.default_account_id
     FROM journals j
     JOIN chart_of_accounts a ON a.id = j.default_account_id
     WHERE j.journal_type = $1 AND j.is_active = true AND a.is_active = true
     ORDER BY j.id LIMIT 1`,
    [counterpartJournalType],
  )).rows[0];
  if (!counterpartJournal) {
    fail(`An active ${data.direction === "in" ? "Sales" : "Purchase"} Journal with an active default account is required`, 404);
  }

  const entryData = {
    entryNumber: `PAY-${payment.id}`,
    journalId: paymentJournal.id,
    accountingDate: data.paymentDate,
    reference: data.reference || payment.payment_number,
    sourceType: "payment",
    sourceId: payment.id,
    status: "posted",
    createdBy: data.createdBy,
  };
  await journalEntryService.validateEntry(entryData, client);
  const entry = await journalEntryModel.create(entryData, client);
  const isCustomerPayment = data.direction === "in";
  const partnerId = isCustomerPayment ? data.customerId : data.vendorId;
  const paymentLine = {
    accountId: paymentJournal.default_account_id,
    partnerId,
    analyticAccountId: null,
    description: `${isCustomerPayment ? "Customer" : "Vendor"} payment ${payment.payment_number}`,
    debit: isCustomerPayment ? data.amount : 0,
    credit: isCustomerPayment ? 0 : data.amount,
  };
  const counterpartLine = {
    accountId: counterpartJournal.default_account_id,
    partnerId,
    analyticAccountId: null,
    description: `${isCustomerPayment ? "Customer" : "Vendor"} payment ${payment.payment_number}`,
    debit: isCustomerPayment ? 0 : data.amount,
    credit: isCustomerPayment ? data.amount : 0,
  };
  await journalEntryService.validateLine(paymentLine, client);
  await journalEntryModel.createLine(entry.id, paymentLine, client);
  await journalEntryService.validateLine(counterpartLine, client);
  await journalEntryModel.createLine(entry.id, counterpartLine, client);
  await journalEntryService.assertBalanced(entry.id, client);
}

async function deletePayment(paymentId) {
  return withTransaction(async (client) => {
    const payment = await model.getForUpdate(paymentId, client);
    if (!payment) fail("Payment not found", 404);
    if (isPostedPayment(payment)) {
      fail("Posted payments cannot be deleted", 409);
    }
    return model.remove(paymentId, client);
  });
}

module.exports = {
  getPayments,
  getPayment,
  createPayment,
  updatePayment,
  deletePayment,
};
