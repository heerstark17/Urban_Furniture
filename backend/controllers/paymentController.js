const service = require("../services/paymentService");

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    const error = new Error("Invalid payment ID");
    error.statusCode = 400;
    throw error;
  }
  return id;
}

function writeError(next, error) {
  next(error);
}

async function list(req, res, next) {
  try {
    res.json(await service.getPayments(req.user.role === "contact" ? req.user.contact_id : null));
  } catch (error) {
    writeError(next, error);
  }
}

async function get(req, res, next) {
  try {
    res.json(await service.getPayment(parseId(req.params.id), req.user.role === "contact" ? req.user.contact_id : null));
  } catch (error) {
    writeError(next, error);
  }
}

async function create(req, res, next) {
  try {
    res.status(201).json(await service.createPayment(req.body, req.user.id, req.user));
  } catch (error) {
    writeError(next, error);
  }
}

async function update(req, res, next) {
  try {
    res.json(await service.updatePayment(parseId(req.params.id), req.body, req.user.id));
  } catch (error) {
    writeError(next, error);
  }
}

async function remove(req, res, next) {
  try {
    res.json({
      message: "Payment deleted successfully",
      payment: await service.deletePayment(parseId(req.params.id)),
    });
  } catch (error) {
    writeError(next, error);
  }
}

module.exports = { list, get, create, update, remove };
