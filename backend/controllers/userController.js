const service = require("../services/userService");

async function list(req, res, next) {
  try {
    const role = req.query.role ? String(req.query.role).toLowerCase() : null;
    res.json(await service.listUsers({ role }));
  } catch (error) {
    next(error);
  }
}

async function create(req, res, next) {
  try {
    res.status(201).json(await service.createContactUser(req.body));
  } catch (error) {
    next(error);
  }
}

module.exports = { list, create };
