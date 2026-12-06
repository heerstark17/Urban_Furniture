const service = require("../services/budgetLineService");
const { badRequest } = require("../utils/httpError");

function parseId(value, label) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest(`Invalid ${label} ID`);
  return id;
}

async function list(req, res, next) {
  try {
    res.json(await service.getLines(parseId(req.params.budgetId, "budget")));
  } catch (error) {
    next(error);
  }
}

async function get(req, res, next) {
  try {
    res.json(await service.getLine(
      parseId(req.params.budgetId, "budget"),
      parseId(req.params.id, "budget line"),
    ));
  } catch (error) {
    next(error);
  }
}

async function create(req, res, next) {
  try {
    res.status(201).json(await service.createLine(
      parseId(req.params.budgetId, "budget"),
      req.body,
    ));
  } catch (error) {
    next(error);
  }
}

async function update(req, res, next) {
  try {
    res.json(await service.updateLine(
      parseId(req.params.budgetId, "budget"),
      parseId(req.params.id, "budget line"),
      req.body,
    ));
  } catch (error) {
    next(error);
  }
}

async function remove(req, res, next) {
  try {
    res.json({
      message: "Budget line deleted successfully",
      budgetLine: await service.deleteLine(
        parseId(req.params.budgetId, "budget"),
        parseId(req.params.id, "budget line"),
      ),
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { list, get, create, update, remove };
