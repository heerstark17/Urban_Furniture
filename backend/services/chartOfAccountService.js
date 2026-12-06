const chartOfAccountModel = require("../models/chartOfAccountModel");
const { badRequest, notFound, conflict } = require("../utils/httpError");

const ACCOUNT_TYPES = ["asset", "liability", "expense", "income", "capital"];

function normalizeAccount(data = {}) {
  const accountCode = String(data.accountCode ?? "").trim();
  const accountName = String(data.accountName ?? "").trim();
  const accountType = String(data.accountType ?? "").trim().toLowerCase();
  const accountSubtype = data.accountSubtype === undefined || data.accountSubtype === null
    || String(data.accountSubtype).trim() === ""
    ? null
    : String(data.accountSubtype).trim().toLowerCase();

  if (!accountCode) throw badRequest("Account code is required", { code: "ACCOUNT_CODE_REQUIRED" });
  if (accountCode.length > 30) throw badRequest("Account code must be 30 characters or fewer");
  if (!accountName) throw badRequest("Account name is required", { code: "ACCOUNT_NAME_REQUIRED" });
  if (accountName.length > 150) throw badRequest("Account name must be 150 characters or fewer");
  if (!ACCOUNT_TYPES.includes(accountType)) {
    throw badRequest("Account type must be asset, liability, expense, income, or capital", {
      code: "INVALID_ACCOUNT_TYPE",
    });
  }

  return { accountCode, accountName, accountType, accountSubtype };
}

async function getAccounts() {
  return chartOfAccountModel.getAllAccounts();
}

async function getAccount(id) {
  const account = await chartOfAccountModel.getAccountById(id);
  if (!account) throw notFound("Account not found", { code: "ACCOUNT_NOT_FOUND" });
  return account;
}

async function createAccount(data) {
  return chartOfAccountModel.createAccount(normalizeAccount(data));
}

async function updateAccount(id, data) {
  await getAccount(id);
  return chartOfAccountModel.updateAccount(id, normalizeAccount(data));
}

async function deleteAccount(id) {
  const account = await getAccount(id);
  if (!account.is_active) throw conflict("Account is already inactive");
  return chartOfAccountModel.deactivateAccount(id);
}

module.exports = {
  getAccounts,
  getAccount,
  createAccount,
  updateAccount,
  deleteAccount,
  normalizeAccount,
};
