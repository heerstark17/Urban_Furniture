const service = require("../services/budgetService");
const { badRequest } = require("../utils/httpError");

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("Invalid budget ID");
  return id;
}

async function list(req, res, next) {
  try {
    res.json(await service.getBudgets());
  } catch (error) {
    next(error);
  }
}

async function get(req, res, next) {
  try {
    res.json(await service.getBudget(parseId(req.params.id)));
  } catch (error) {
    next(error);
  }
}

async function create(req, res, next) {
  try {
    res.status(201).json(await service.createBudget(req.body, req.user.id));
  } catch (error) {
    next(error);
  }
}

async function update(req, res, next) {
  try {
    res.json(await service.updateBudget(parseId(req.params.id), req.body, req.user.id));
  } catch (error) {
    next(error);
  }
}

async function remove(req, res, next) {
  try {
    res.json({
      message: "Budget deleted successfully",
      budget: await service.deleteBudget(parseId(req.params.id)),
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { list, get, create, update, remove };
