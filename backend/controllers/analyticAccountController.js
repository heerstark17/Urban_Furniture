const service = require("../services/analyticAccountService");
function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    const error = new Error("Invalid analytic account ID");
    error.statusCode = 400;
    throw error;
  }
  return id;
}
function status(error) {
  return error.message === "Analytic account not found" ? 404 : 400;
}
async function list(req, res, next) {
  try {
    res.json(await service.getAnalyticAccounts());
  } catch (error) {
    next(error);
  }
}
async function get(req, res, next) {
  try {
    res.json(await service.getAnalyticAccount(parseId(req.params.id)));
  } catch (error) {
    next(error);
  }
}
async function create(req, res, next) {
  try {
    res.status(201).json(await service.createAnalyticAccount(req.body));
  } catch (error) {
    next(error);
  }
}
async function update(req, res, next) {
  try {
    res.json(
      await service.updateAnalyticAccount(parseId(req.params.id), req.body),
    );
  } catch (error) {
    next(error);
  }
}
async function remove(req, res, next) {
  try {
    res.json({
      message: "Analytic account deactivated successfully",
      analyticAccount: await service.deleteAnalyticAccount(
        parseId(req.params.id),
      ),
    });
  } catch (error) {
    next(error);
  }
}
module.exports = { list, get, create, update, remove };
