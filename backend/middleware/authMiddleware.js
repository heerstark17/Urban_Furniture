const jwt = require("jsonwebtoken");
const { forbidden, unauthorized } = require("../utils/httpError");

const VALID_ROLES = ["admin", "accountant", "contact"];

function getSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET must be configured");
  }
  return process.env.JWT_SECRET;
}

function readToken(req) {
  const authorization = req.headers.authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (match) return match[1].trim();
  if (req.cookies && req.cookies.authToken) return req.cookies.authToken;
  return null;
}

function authenticateToken(req, res, next) {
  const token = readToken(req);

  if (!token) {
    return next(unauthorized("Authentication token is required", { code: "TOKEN_REQUIRED" }));
  }

  try {
    const payload = jwt.verify(token, getSecret(), { algorithms: ["HS256"] });
    const id = Number(payload.id ?? payload.sub);
    const role = payload.role;

    if (!Number.isInteger(id) || id <= 0 || !VALID_ROLES.includes(role)) {
      throw new Error("Invalid authentication claims");
    }

    if (role === "contact" && !payload.contact_id) {
      throw new Error("Invalid authentication claims");
    }

    req.user = {
      id,
      login_id: payload.login_id,
      full_name: payload.full_name,
      email: payload.email,
      role,
      contact_id: payload.contact_id ? String(payload.contact_id) : null,
    };

    return next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return next(unauthorized("Authentication token has expired", { code: "TOKEN_EXPIRED" }));
    }
    return next(unauthorized("Invalid or expired authentication token", { code: "INVALID_TOKEN" }));
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(forbidden("You do not have permission to access this resource", { code: "ROLE_FORBIDDEN" }));
    }
    return next();
  };
}

function requireOwnContact(req, res, next) {
  if (req.user.role !== "contact" || String(req.params.id) !== String(req.user.contact_id)) {
    return next(forbidden("You do not have permission to access this contact", { code: "CONTACT_FORBIDDEN" }));
  }
  return next();
}

function contactScope(req) {
  return req.user?.role === "contact" ? req.user.contact_id : null;
}

module.exports = {
  authenticateToken,
  requireRole,
  requireOwnContact,
  contactScope,
  getSecret,
};
