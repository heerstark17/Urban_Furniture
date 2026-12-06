const reportService = require("../services/reportService");

async function getDashboard(req, res, next) {
  try {
    res.json(await reportService.getDashboard(req.query));
  } catch (error) {
    next(error);
  }
}

module.exports = { getDashboard };
