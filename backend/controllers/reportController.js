const service = require("../services/reportService");

async function profitLoss(req, res, next) {
  try {
    res.json(await service.getProfitAndLoss(req.query));
  } catch (error) {
    next(error);
  }
}

async function balanceSheet(req, res, next) {
  try {
    res.json(await service.getBalanceSheet(req.query));
  } catch (error) {
    next(error);
  }
}

async function budget(req, res, next) {
  try {
    res.json(await service.getBudgetReport(req.query));
  } catch (error) {
    next(error);
  }
}

module.exports = { profitLoss, balanceSheet, budget };
