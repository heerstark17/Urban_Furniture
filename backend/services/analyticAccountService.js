const model = require("../models/analyticAccountModel");
const { badRequest, notFound, conflict } = require("../utils/httpError");

function normalize(data = {}) {
  const name = String(data.name ?? "").trim();
  const analyticType = String(data.analyticType ?? "").trim().toLowerCase();

  if (!name) throw badRequest("Analytic account name is required", { code: "ANALYTIC_NAME_REQUIRED" });
  if (name.length > 150) throw badRequest("Analytic account name must be 150 characters or fewer");
  if (!["income", "expense"].includes(analyticType)) {
    throw badRequest("Analytic type must be income or expense", { code: "INVALID_ANALYTIC_TYPE" });
  }

  return { name, analyticType };
}

async function getAnalyticAccounts() {
  return model.getAll();
}

async function getAnalyticAccount(id) {
  const item = await model.getById(id);
  if (!item) throw notFound("Analytic account not found", { code: "ANALYTIC_NOT_FOUND" });
  return item;
}

async function createAnalyticAccount(data) {
  return model.create(normalize(data));
}

async function updateAnalyticAccount(id, data) {
  const existing = await getAnalyticAccount(id);
  return model.update(id, normalize({
    name: data.name ?? existing.name,
    analyticType: data.analyticType ?? existing.analytic_type,
  }));
}

async function deleteAnalyticAccount(id) {
  const item = await getAnalyticAccount(id);
  if (!item.is_active) throw conflict("Analytic account is already inactive");
  return model.deactivate(id);
}

module.exports = {
  getAnalyticAccounts,
  getAnalyticAccount,
  createAnalyticAccount,
  updateAnalyticAccount,
  deleteAnalyticAccount,
};
