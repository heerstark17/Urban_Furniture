const DEFAULT_CODES = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  405: "METHOD_NOT_ALLOWED",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  415: "UNSUPPORTED_MEDIA_TYPE",
  422: "UNPROCESSABLE_ENTITY",
  429: "TOO_MANY_REQUESTS",
  500: "INTERNAL_SERVER_ERROR",
  503: "SERVICE_UNAVAILABLE",
};

/**
 * Error type used across the API. Anything thrown as an HttpError is considered
 * an expected, client-facing failure and never leaks an internal stack trace.
 */
class HttpError extends Error {
  constructor(message, statusCode = 400, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.status = statusCode;
    this.code = options.code || DEFAULT_CODES[statusCode] || "ERROR";
    this.details = options.details;
    this.expose = statusCode < 500;
    this.isOperational = true;
  }
}

function httpError(message, statusCode = 400, options = {}) {
  return new HttpError(message, statusCode, options);
}

function badRequest(message, options) {
  return httpError(message, 400, options);
}

function unauthorized(message = "Authentication required", options) {
  return httpError(message, 401, options);
}

function forbidden(message = "You do not have permission to perform this action", options) {
  return httpError(message, 403, options);
}

function notFound(message = "Resource not found", options) {
  return httpError(message, 404, options);
}

function conflict(message, options) {
  return httpError(message, 409, options);
}

function unprocessable(message, options) {
  return httpError(message, 422, options);
}

module.exports = {
  HttpError,
  httpError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  unprocessable,
};
