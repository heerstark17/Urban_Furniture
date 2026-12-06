const bcrypt = require("bcryptjs");
const { pool } = require("../config/db");
const { badRequest, conflict, notFound } = require("../utils/httpError");
const { parseId } = require("../utils/validation");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOGIN_PATTERN = /^[a-z0-9][a-z0-9._-]{2,49}$/;

function normalizeEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw badRequest("Please provide a valid email address", { code: "INVALID_EMAIL" });
  }
  return email;
}

function normalizeLoginId(value, email) {
  const candidate = String(value ?? "").trim().toLowerCase()
    || email.split("@")[0];
  if (!LOGIN_PATTERN.test(candidate)) {
    throw badRequest(
      "Login ID must be 3-50 characters and use letters, numbers, dots, dashes, or underscores",
      { code: "INVALID_LOGIN_ID" },
    );
  }
  return candidate;
}

function normalizePassword(value) {
  const password = String(value ?? "");
  if (password.length < 8) {
    throw badRequest("Password must be at least 8 characters long", { code: "WEAK_PASSWORD" });
  }
  if (password.length > 128) {
    throw badRequest("Password must be 128 characters or fewer", { code: "PASSWORD_TOO_LONG" });
  }
  return password;
}

async function listUsers({ role = null } = {}) {
  const result = await pool.query(
    `SELECT id, login_id, full_name, email, role, contact_id, is_active
     FROM users
     WHERE is_active = true
       AND ($1::TEXT IS NULL OR role = $1)
     ORDER BY full_name ASC, id ASC`,
    [role],
  );
  return result.rows;
}

async function createContactUser(data = {}) {
  const contactId = parseId(data.contactId, "Contact", { required: true });
  const contact = (await pool.query(
    `SELECT id, name, email, is_active
     FROM contacts
     WHERE id = $1`,
    [contactId],
  )).rows[0];

  if (!contact) throw notFound("Contact not found", { code: "CONTACT_NOT_FOUND" });
  if (!contact.is_active) throw conflict("Archived contacts cannot be given portal access");

  const existing = (await pool.query(
    "SELECT id FROM users WHERE contact_id = $1",
    [contactId],
  )).rows[0];
  if (existing) {
    throw conflict("This contact already has a portal login", { code: "CONTACT_USER_EXISTS" });
  }

  const email = normalizeEmail(data.email || contact.email);
  const loginId = normalizeLoginId(data.loginId, email);
  const password = normalizePassword(data.password);

  if ((await pool.query("SELECT id FROM users WHERE LOWER(email) = LOWER($1)", [email])).rows[0]) {
    throw conflict("A user with this email address already exists", { code: "USER_EMAIL_TAKEN" });
  }
  if ((await pool.query("SELECT id FROM users WHERE LOWER(login_id) = LOWER($1)", [loginId])).rows[0]) {
    throw conflict("A user with this login ID already exists", { code: "USER_LOGIN_TAKEN" });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const result = await pool.query(
    `INSERT INTO users (login_id, full_name, email, password_hash, role, contact_id)
     VALUES ($1, $2, $3, $4, 'contact', $5)
     RETURNING id, login_id, full_name, email, role, contact_id, is_active`,
    [loginId, contact.name, email, passwordHash, contactId],
  );

  return result.rows[0];
}

module.exports = {
  listUsers,
  createContactUser,
};
