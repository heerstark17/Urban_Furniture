const taxModel = require("../models/taxModel");
const { badRequest, notFound, conflict } = require("../utils/httpError");

function parseAccountId(value, label) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw badRequest(`${label} is required`, { code: "TAX_ACCOUNT_REQUIRED" });
  }
  return id;
}

function normalizeTax(data = {}) {
  const name = String(data.name ?? "").trim();
  if (!name) throw badRequest("Tax name is required", { code: "TAX_NAME_REQUIRED" });
  if (name.length > 100) throw badRequest("Tax name must be 100 characters or fewer");

  if (data.rate === undefined || data.rate === null || String(data.rate).trim() === "") {
    throw badRequest("Tax rate is required", { code: "TAX_RATE_REQUIRED" });
  }

  const rate = Number(data.rate);
  if (!Number.isFinite(rate)) throw badRequest("Tax rate must be a number");
  if (rate < 0 || rate > 100) throw badRequest("Tax rate must be between 0 and 100");

  return {
    name,
    rate,
    salesTaxAccountId: parseAccountId(data.salesTaxAccountId, "Sales tax account"),
    purchaseTaxAccountId: parseAccountId(data.purchaseTaxAccountId, "Purchase tax account"),
  };
}

async function validateAccounts(data) {
  const salesAccount = await taxModel.getActiveAccountById(data.salesTaxAccountId);
  if (!salesAccount) throw notFound("Sales tax account not found or inactive");
  if (salesAccount.account_type !== "liability") {
    throw badRequest("Sales tax account must be a liability account");
  }

  const purchaseAccount = await taxModel.getActiveAccountById(data.purchaseTaxAccountId);
  if (!purchaseAccount) throw notFound("Purchase tax account not found or inactive");
  if (purchaseAccount.account_type !== "asset") {
    throw badRequest("Purchase tax account must be an asset account");
  }
}

async function getTaxes() {
  return taxModel.getAllTaxes();
}

async function getTax(id) {
  const tax = await taxModel.getTaxById(id);
  if (!tax) throw notFound("Tax not found", { code: "TAX_NOT_FOUND" });
  return tax;
}

async function createTax(data) {
  const taxData = normalizeTax(data);
  await validateAccounts(taxData);
  return taxModel.createTax(taxData);
}

async function updateTax(id, data) {
  await getTax(id);
  const taxData = normalizeTax(data);
  await validateAccounts(taxData);
  return taxModel.updateTax(id, taxData);
}

async function deleteTax(id) {
  const tax = await getTax(id);
  if (!tax.is_active) throw conflict("Tax is already inactive");
  return taxModel.deactivateTax(id);
}

module.exports = {
  getTaxes,
  getTax,
  createTax,
  updateTax,
  deleteTax,
};
