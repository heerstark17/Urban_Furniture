const model = require("../models/budgetLineModel");
const { badRequest, notFound, conflict } = require("../utils/httpError");

function normalize(data = {}) {
  const analyticAccountId = Number(data.analyticAccountId);
  const plannedAmount = Number(data.plannedAmount);

  if (!Number.isInteger(analyticAccountId) || analyticAccountId <= 0) {
    throw badRequest("Analytic account is required", { code: "BUDGET_LINE_ANALYTIC_REQUIRED" });
  }
  if (data.plannedAmount === undefined || data.plannedAmount === null || data.plannedAmount === ""
    || !Number.isFinite(plannedAmount) || plannedAmount < 0) {
    throw badRequest("Planned amount must be greater than or equal to 0");
  }

  return { analyticAccountId, plannedAmount: Number(plannedAmount.toFixed(2)) };
}

async function ensureBudget(id) {
  if (!(await model.budgetExists(id))) throw notFound("Budget not found", { code: "BUDGET_NOT_FOUND" });
}

async function getLines(budgetId) {
  await ensureBudget(budgetId);
  return model.getAll(budgetId);
}

async function getLine(budgetId, id) {
  await ensureBudget(budgetId);
  const line = await model.getById(budgetId, id);
  if (!line) throw notFound("Budget line not found for this budget", { code: "BUDGET_LINE_NOT_FOUND" });
  return line;
}

async function validate(data) {
  if (!(await model.activeAnalytic(data.analyticAccountId))) {
    throw notFound("Analytic account not found or inactive");
  }
}

async function createLine(budgetId, data) {
  await ensureBudget(budgetId);
  const lineData = normalize(data);
  await validate(lineData);
  return model.create(budgetId, lineData);
}

async function updateLine(budgetId, id, data) {
  const existing = await getLine(budgetId, id);
  const lineData = normalize({
    analyticAccountId: data.analyticAccountId ?? existing.analytic_account_id,
    plannedAmount: data.plannedAmount ?? existing.planned_amount,
  });
  await validate(lineData);
  return model.update(budgetId, id, lineData);
}

async function deleteLine(budgetId, id) {
  await getLine(budgetId, id);
  return model.remove(budgetId, id);
}

module.exports = {
  getLines,
  getLine,
  createLine,
  updateLine,
  deleteLine,
};
