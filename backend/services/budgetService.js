const model = require("../models/budgetModel");
const { toLocalDateString } = require("../utils/validation");
const { badRequest, notFound, conflict } = require("../utils/httpError");

const STATUSES = ["draft", "confirmed", "revised", "cancelled"];

function optionalId(value, label) {
  if (value === undefined || value === null || value === "") return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest(`${label} must be a valid ID`);
  return id;
}

function dateString(value, label) {
  if (!value) throw badRequest(`${label} is required`, { code: "BUDGET_DATE_REQUIRED" });
  const date = value instanceof Date ? toLocalDateString(value) : String(value).slice(0, 10);
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)
    || Number.isNaN(parsed.getTime())
    || parsed.toISOString().slice(0, 10) !== date) {
    throw badRequest(`${label} must be a valid date in YYYY-MM-DD format`);
  }
  return date;
}

function normalize(data = {}, actorId) {
  const budgetName = String(data.budgetName ?? "").trim();
  if (!budgetName) throw badRequest("Budget name is required", { code: "BUDGET_NAME_REQUIRED" });
  if (budgetName.length > 150) throw badRequest("Budget name must be 150 characters or fewer");

  const startDate = dateString(data.startDate, "Start date");
  const endDate = dateString(data.endDate, "End date");
  if (endDate < startDate) throw badRequest("End date must be on or after start date");

  const status = String(data.status ?? "draft").trim().toLowerCase();
  if (!STATUSES.includes(status)) {
    throw badRequest("Status must be draft, confirmed, revised, or cancelled");
  }

  return {
    budgetName,
    startDate,
    endDate,
    status,
    responsibleUserId: optionalId(data.responsibleUserId, "Responsible user"),
    createdBy: optionalId(actorId, "Created by"),
    revisedFromId: optionalId(data.revisedFromId, "Revised from"),
  };
}

async function getBudgets() {
  return model.getAll();
}

async function getBudget(id) {
  const item = await model.getById(id);
  if (!item) throw notFound("Budget not found", { code: "BUDGET_NOT_FOUND" });
  return item;
}

async function validate(data, id) {
  if (data.responsibleUserId && !(await model.userExists(data.responsibleUserId))) {
    throw notFound("Responsible user not found or inactive");
  }
  if (data.createdBy && !(await model.userExists(data.createdBy))) {
    throw notFound("Created by user not found or inactive");
  }
  if (id && data.revisedFromId === id) {
    throw badRequest("Budget cannot reference itself as revised from");
  }
  if (data.revisedFromId && !(await model.getById(data.revisedFromId))) {
    throw notFound("Revised from budget not found");
  }
}

async function createBudget(data, actorId) {
  const budgetData = normalize(data, actorId);
  await validate(budgetData, null);
  return model.create(budgetData);
}

async function updateBudget(id, data, actorId) {
  const existing = await getBudget(id);
  const merged = {
    budgetName: data.budgetName ?? existing.budget_name,
    startDate: data.startDate ?? existing.start_date,
    endDate: data.endDate ?? existing.end_date,
    status: data.status ?? existing.status,
    responsibleUserId: data.responsibleUserId === undefined
      ? existing.responsible_user_id
      : data.responsibleUserId,
    revisedFromId: data.revisedFromId === undefined
      ? existing.revised_from_id
      : data.revisedFromId,
    createdBy: existing.created_by ?? actorId,
  };
  const budgetData = normalize(merged, merged.createdBy);
  await validate(budgetData, id);
  return model.update(id, budgetData);
}

async function deleteBudget(id) {
  const budget = await getBudget(id);
  if (!["draft", "cancelled"].includes(budget.status)) {
    throw conflict("Only draft or cancelled budgets can be deleted");
  }
  return model.remove(id);
}

module.exports = {
  getBudgets,
  getBudget,
  createBudget,
  updateBudget,
  deleteBudget,
};
