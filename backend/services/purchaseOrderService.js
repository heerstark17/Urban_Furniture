const model = require("../models/purchaseOrderModel");
const billService = require("./vendorBillService");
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
  return {
    poNumber: requiredText(data.poNumber ?? existing?.po_number, "Purchase order number", { maxLength: 50 }),
    vendorId: parseId(data.vendorId ?? existing?.vendor_id, "Vendor", { required: true }),
    orderDate: parseDate(
      data.orderDate ?? existing?.order_date ?? new Date().toISOString().slice(0, 10),
      "Order date",
    ),
    status: enumValue(data.status ?? existing?.status, "Status", STATUSES, { fallback: "draft" }),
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
  if (!(await model.activeVendor(data.vendorId))) {
    throw notFound("Vendor not found, inactive, or not a vendor");
  }
  if (data.createdBy && !(await model.activeUser(data.createdBy))) {
    throw notFound("Created by user not found or inactive");
  }
}

async function validateLine(data) {
  if (!(await model.activeProduct(data.productId))) throw notFound("Product not found or inactive");
  if (data.analyticAccountId && !(await model.activeAnalytic(data.analyticAccountId))) {
    throw notFound("Analytic account not found or inactive");
  }
  if (data.accountId) {
    const account = await model.activeAccount(data.accountId);
    if (!account) throw notFound("Account not found or inactive");
    if (!["expense", "asset"].includes(account.account_type)) {
      throw badRequest("Purchase order line account must be an expense or asset account");
    }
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
  throw conflict(`Invalid purchase order status transition from ${existing} to ${next}`);
}

async function assertConfirmable(orderId) {
  const lines = await model.getLines(orderId);
  if (!lines.length) {
    throw badRequest("A purchase order must have at least one line before it can be confirmed");
  }
  for (const line of lines) {
    if (!line.account_id) {
      throw badRequest("Every purchase order line needs an expense or asset account before confirmation");
    }
  }
}

async function getPurchaseOrders(contactId) {
  return model.getAll(contactId);
}

async function getPurchaseOrder(orderId, contactId) {
  const item = contactId
    ? await model.getByIdForContact(orderId, contactId)
    : await model.getById(orderId);
  if (!item) throw notFound("Purchase order not found", { code: "PURCHASE_ORDER_NOT_FOUND" });
  return item;
}

async function createPurchaseOrder(data, actorId) {
  const orderData = normalizeOrder(data, actorId);
  if (orderData.status !== "draft") {
    throw badRequest("Purchase orders must be created as draft");
  }
  await validateOrder(orderData);
  return model.create(orderData);
}

async function updatePurchaseOrder(orderId, data, actorId) {
  const existing = await getPurchaseOrder(orderId);
  const orderData = normalizeOrder(data, actorId, existing);
  await validateOrder(orderData);
  transition(existing.status, orderData.status);

  if (existing.status !== "draft") {
    if (String(existing.vendor_id) !== String(orderData.vendorId)
      || dateOnly(existing.order_date) !== orderData.orderDate) {
      throw conflict("Confirmed or cancelled purchase orders cannot change vendor or order date");
    }
  }

  if (orderData.status === "confirmed" && existing.status !== "confirmed") {
    await assertConfirmable(orderId);
  }

  return model.update(orderId, orderData);
}

async function deletePurchaseOrder(orderId) {
  const existing = await getPurchaseOrder(orderId);
  if (existing.status !== "draft") {
    throw conflict("Only draft purchase orders can be deleted");
  }
  return model.remove(orderId);
}

async function editableOrder(orderId) {
  const order = await getPurchaseOrder(orderId);
  if (order.status !== "draft") {
    throw conflict("Lines can only be changed on draft purchase orders");
  }
  return order;
}

async function getLines(orderId, contactId) {
  await getPurchaseOrder(orderId, contactId);
  return model.getLines(orderId);
}

async function getLine(orderId, lineId, contactId) {
  await getPurchaseOrder(orderId, contactId);
  const line = await model.getLine(orderId, lineId);
  if (!line) throw notFound("Purchase order line not found for this purchase order");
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

async function convertToBill(orderId, actorId) {
  return billService.createFromPurchaseOrder(orderId, actorId);
}

module.exports = {
  getPurchaseOrders,
  getPurchaseOrder,
  createPurchaseOrder,
  updatePurchaseOrder,
  deletePurchaseOrder,
  getLines,
  getLine,
  createLine,
  updateLine,
  deleteLine,
  convertToBill,
};
