const { randomUUID } = require("crypto");
const { HttpError, httpError } = require("../utils/httpError");

const IS_PRODUCTION = process.env.NODE_ENV === "production";

const UNIQUE_CONSTRAINTS = {
  users_email_key: "A user with this email address already exists",
  users_login_id_key: "A user with this login ID already exists",
  users_contact_id_key: "This contact is already linked to a user",
  contacts_email_key: "A contact with this email address already exists",
  chart_of_accounts_account_code_key: "An account with this code already exists",
  chart_of_accounts_account_name_key: "An account with this name already exists",
  products_name_key: "A product with this name already exists",
  taxes_name_key: "A tax with this name already exists",
  journals_journal_name_key: "A journal with this name already exists",
  analytic_accounts_name_key: "An analytic account with this name already exists",
  sales_orders_so_number_key: "A sales order with this number already exists",
  customer_invoices_invoice_number_key: "An invoice with this number already exists",
  customer_invoices_so_id_key: "This sales order already has an invoice",
  purchase_orders_po_number_key: "A purchase order with this number already exists",
  vendor_bills_bill_number_key: "A vendor bill with this number already exists",
  vendor_bills_po_id_key: "This purchase order already has a vendor bill",
  payments_payment_number_key: "A payment with this number already exists",
  journal_entries_entry_number_key: "A journal entry with this number already exists",
  budgets_revised_from_id_key: "This budget already has a revision",
  budget_lines_budget_id_analytic_account_id_key:
    "This analytic account is already present on the budget",
};

const PG_ERRORS = {
  "23502": { status: 400, message: "A required value is missing", code: "NOT_NULL_VIOLATION" },
  "23503": { status: 409, message: "This record is referenced by another record and cannot be changed", code: "FOREIGN_KEY_VIOLATION" },
  "23514": { status: 400, message: "The request violates a data constraint", code: "CHECK_VIOLATION" },
  "22P02": { status: 400, message: "A value has an invalid format", code: "INVALID_TEXT_REPRESENTATION" },
  "22001": { status: 400, message: "A value is too long", code: "STRING_DATA_RIGHT_TRUNCATION" },
  "22003": { status: 400, message: "A numeric value is out of range", code: "NUMERIC_VALUE_OUT_OF_RANGE" },
  "22007": { status: 400, message: "A date or time value is invalid", code: "INVALID_DATETIME_FORMAT" },
  "22008": { status: 400, message: "A date or time value is out of range", code: "DATETIME_FIELD_OVERFLOW" },
  "40001": { status: 409, message: "The request conflicted with another transaction, please retry", code: "SERIALIZATION_FAILURE" },
  "40P01": { status: 409, message: "The request conflicted with another transaction, please retry", code: "DEADLOCK_DETECTED" },
  "57014": { status: 503, message: "The database request timed out, please retry", code: "QUERY_CANCELED" },
  "53300": { status: 503, message: "The database is at capacity, please retry", code: "TOO_MANY_CONNECTIONS" },
  "08000": { status: 503, message: "The database is unavailable, please retry", code: "CONNECTION_EXCEPTION" },
  "08003": { status: 503, message: "The database is unavailable, please retry", code: "CONNECTION_DOES_NOT_EXIST" },
  "08006": { status: 503, message: "The database is unavailable, please retry", code: "CONNECTION_FAILURE" },
  "42P01": { status: 500, message: "The database schema is not initialized", code: "UNDEFINED_TABLE" },
};

function uniqueConstraintMessage(error) {
  if (error.constraint && UNIQUE_CONSTRAINTS[error.constraint]) {
    return UNIQUE_CONSTRAINTS[error.constraint];
  }
  const match = /Key \(([^)]+)\)=/.exec(error.detail || "");
  if (match) {
    return `A record with the same ${match[1].replaceAll("_", " ")} already exists`;
  }
  return "A record with the same value already exists";
}

function normalizeError(error) {
  if (error instanceof HttpError) {
    return {
      status: error.statusCode,
      message: error.message,
      code: error.code,
      details: error.details,
      expose: true,
    };
  }

  if (!error || typeof error !== "object") {
    return {
      status: 500,
      message: "Internal server error",
      code: "INTERNAL_SERVER_ERROR",
      expose: false,
    };
  }

  if (error.type === "entity.parse.failed" || (error instanceof SyntaxError && error.status === 400)) {
    return {
      status: 400,
      message: "The request body contains invalid JSON",
      code: "INVALID_JSON",
      expose: true,
    };
  }

  if (error.type === "entity.too.large") {
    return {
      status: 413,
      message: "The request body is too large",
      code: "PAYLOAD_TOO_LARGE",
      expose: true,
    };
  }

  if (error.name === "JsonWebTokenError") {
    return {
      status: 401,
      message: "Invalid authentication token",
      code: "INVALID_TOKEN",
      expose: true,
    };
  }

  if (error.name === "TokenExpiredError") {
    return {
      status: 401,
      message: "Authentication token has expired",
      code: "TOKEN_EXPIRED",
      expose: true,
    };
  }

  if (error.code === "23505") {
    return {
      status: 409,
      message: uniqueConstraintMessage(error),
      code: "UNIQUE_VIOLATION",
      expose: true,
    };
  }

  if (PG_ERRORS[error.code]) {
    return {
      status: PG_ERRORS[error.code].status,
      message: PG_ERRORS[error.code].message,
      code: PG_ERRORS[error.code].code,
      expose: true,
    };
  }

  if (["ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN"].includes(error.code)) {
    return {
      status: 503,
      message: "A required service is unavailable, please retry",
      code: "UPSTREAM_UNAVAILABLE",
      expose: true,
    };
  }

  const status = Number(error.statusCode || error.status);
  if (Number.isInteger(status) && status >= 400 && status <= 599) {
    return {
      status,
      message: status >= 500 ? "Internal server error" : error.message,
      code: error.code || "REQUEST_ERROR",
      details: error.details,
      expose: status < 500,
    };
  }

  return {
    status: 500,
    message: "Internal server error",
    code: "INTERNAL_SERVER_ERROR",
    expose: false,
  };
}

function requestContext(req, res, next) {
  const incoming = req.headers["x-request-id"];
  req.id = typeof incoming === "string" && incoming.length <= 128 ? incoming : randomUUID();
  req.startedAt = Date.now();
  res.setHeader("X-Request-Id", req.id);
  next();
}

function notFoundHandler(req, res, next) {
  next(httpError(`Route ${req.method} ${req.originalUrl} was not found`, 404, { code: "ROUTE_NOT_FOUND" }));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const normalized = normalizeError(error);
  const duration = req.startedAt ? `${Date.now() - req.startedAt}ms` : "n/a";
  const logPayload = {
    requestId: req.id,
    method: req.method,
    path: req.originalUrl,
    status: normalized.status,
    code: normalized.code,
    duration,
  };

  if (normalized.status >= 500) {
    console.error("[api:error]", logPayload, error?.stack || error);
  } else if (!IS_PRODUCTION) {
    console.warn("[api:warn]", logPayload, normalized.message);
  }

  const body = {
    success: false,
    message: normalized.expose ? normalized.message : "Internal server error",
    code: normalized.code,
    requestId: req.id,
  };

  if (normalized.details !== undefined && normalized.expose) {
    body.details = normalized.details;
  }

  if (!IS_PRODUCTION && normalized.status >= 500 && error?.stack) {
    body.stack = error.stack;
  }

  res.status(normalized.status).json(body);
}

function asyncHandler(handler) {
  return function wrapped(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

module.exports = {
  requestContext,
  notFoundHandler,
  errorHandler,
  asyncHandler,
};
