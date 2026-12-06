const model = require("../models/salesOrderModel");
const invoiceService = require("./customerInvoiceService");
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

const STATUSES = ["draft", "confirmed", "cancelled"];

function normalizeOrder(data = {}, actorId, existing = null) {
  const status = enumValue(
    data.status ?? existing?.status,
    "Status",
    STATUSES,
    { fallback: "draft" },
  );

  return {
    soNumber: requiredText(data.soNumber ?? existing?.so_number, "Sales order number", { maxLength: 50 }),
    customerId: parseId(data.customerId ?? existing?.customer_id, "Customer", { required: true }),
    orderDate: parseDate(
      data.orderDate ?? existing?.order_date ?? new Date().toISOString().slice(0, 10),
      "Order date",
    ),
    status,
    notes: data.notes === undefined ? (existing?.notes ?? null) : optionalText(data.notes),
    createdBy: parseId(existing?.created_by ?? actorId, "Created by", { required: true }),
  };
}

function normalizeLine(data = {}) {
  return {
    productId: parseId(data.productId, "Product", { required: true }),
    analyticAccountId: parseId(data.analyticAccountId, "Analytic account"),
    accountId: parseId(data.accountId, "Account"),
    taxId: parseId(data.taxId, "Tax"),
    quantity: parseDecimal(data.quantity, "Quantity", { min: 0.000001, decimals: 3 }),
    unitPrice: parseDecimal(data.unitPrice, "Unit price", { min: 0 }),
    taxRate: 0,
  };
}

async function validateOrder(data) {
  if (!(await model.activeCustomer(data.customerId))) {
    throw notFound("Customer not found, inactive, or not a customer");
  }
  if (data.createdBy && !(await model.activeUser(data.createdBy))) {
    throw notFound("Created by user not found or inactive");
  }
}

async function validateLine(data) {
  if (!(await model.activeProduct(data.productId))) throw notFound("Product not found or inactive");
  if (data.taxId) {
    const tax = await model.activeTax(data.taxId);
    if (!tax) throw notFound("Tax not found or inactive");
    data.taxRate = Number(tax.rate);
  }
  if (data.analyticAccountId && !(await model.activeAnalytic(data.analyticAccountId))) {
    throw notFound("Analytic account not found or inactive");
  }
  if (data.accountId) {
    const account = await model.activeAccount(data.accountId);
    if (!account) throw notFound("Account not found or inactive");
    if (account.account_type !== "income") {
      throw badRequest("Sales order line account must be an income account");
    }
  }
}

function transition(existing, next) {
  if (existing === next) return;
  if (existing === "draft" && ["confirmed", "cancelled"].includes(next)) return;
  throw conflict(`Invalid sales order status transition from ${existing} to ${next}`);
}

async function assertConfirmable(orderId) {
  const lines = await model.getLines(orderId);
  if (!lines.length) {
    throw badRequest("A sales order must have at least one line before it can be confirmed");
  }
  for (const line of lines) {
    if (!line.account_id) {
      throw badRequest("Every sales order line needs an income account before confirmation");
    }
  }
}

async function getSalesOrders(contactId) {
  return model.getAll(contactId);
}

async function getSalesOrder(orderId, contactId) {
  const item = contactId
    ? await model.getByIdForContact(orderId, contactId)
    : await model.getById(orderId);
  if (!item) throw notFound("Sales order not found", { code: "SALES_ORDER_NOT_FOUND" });
  return item;
}

async function createSalesOrder(data, actorId) {
  const orderData = normalizeOrder(data, actorId);
  if (orderData.status !== "draft") {
    throw badRequest("Sales orders must be created as draft");
  }
  await validateOrder(orderData);
  return model.create(orderData);
}

async function updateSalesOrder(orderId, data, actorId) {
  const existing = await getSalesOrder(orderId);
  const orderData = normalizeOrder(data, actorId, existing);
  await validateOrder(orderData);
  transition(existing.status, orderData.status);

  if (existing.status !== "draft") {
    if (String(existing.customer_id) !== String(orderData.customerId)
      || dateOnly(existing.order_date) !== orderData.orderDate) {
      throw conflict("Confirmed or cancelled sales orders cannot change customer or order date");
    }
  }

  if (orderData.status === "confirmed" && existing.status !== "confirmed") {
    await assertConfirmable(orderId);
  }

  return model.update(orderId, orderData);
}

async function deleteSalesOrder(orderId) {
  const existing = await getSalesOrder(orderId);
  if (existing.status !== "draft") {
    throw conflict("Only draft sales orders can be deleted");
  }
  return model.remove(orderId);
}

async function editableOrder(orderId) {
  const order = await getSalesOrder(orderId);
  if (order.status !== "draft") {
    throw conflict("Lines can only be changed on draft sales orders");
  }
  return order;
}

async function getLines(orderId, contactId) {
  await getSalesOrder(orderId, contactId);
  return model.getLines(orderId);
}

async function getLine(orderId, lineId, contactId) {
  await getSalesOrder(orderId, contactId);
  const line = await model.getLine(orderId, lineId);
  if (!line) throw notFound("Sales order line not found for this sales order");
  return line;
}

async function createLine(orderId, data) {
  await editableOrder(orderId);
  const lineData = normalizeLine(data);
  await validateLine(lineData);
  return model.createLine(orderId, lineData);
}

async function updateLine(orderId, lineId, data) {
  await editableOrder(orderId);
  const existing = await getLine(orderId, lineId);
  const lineData = normalizeLine({
    productId: data.productId ?? existing.product_id,
    analyticAccountId: data.analyticAccountId === undefined ? existing.analytic_account_id : data.analyticAccountId,
    accountId: data.accountId === undefined ? existing.account_id : data.accountId,
    taxId: data.taxId === undefined ? existing.tax_id : data.taxId,
    quantity: data.quantity ?? existing.quantity,
    unitPrice: data.unitPrice ?? existing.unit_price,
  });
  await validateLine(lineData);
  return model.updateLine(orderId, lineId, lineData);
}

async function deleteLine(orderId, lineId) {
  await editableOrder(orderId);
  await getLine(orderId, lineId);
  return model.removeLine(orderId, lineId);
}

async function convertToInvoice(orderId, actorId) {
  return invoiceService.createFromSalesOrder(orderId, actorId);
}

module.exports = {
  getSalesOrders,
  getSalesOrder,
  createSalesOrder,
  updateSalesOrder,
  deleteSalesOrder,
  getLines,
  getLine,
  createLine,
  updateLine,
  deleteLine,
  convertToInvoice,
};
