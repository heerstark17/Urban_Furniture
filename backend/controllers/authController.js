const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const userModel = require("../models/User");
const { getSecret } = require("../middleware/authMiddleware");
const { badRequest, unauthorized, notFound } = require("../utils/httpError");

// A real hash so failed logins always spend the same amount of time comparing.
const DUMMY_HASH = "$2b$10$CwTycUXWue0Thq9StjUM0uJ8O7z3lR0hZF5gC0i7wLq8m9n1oP2qS";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function publicUser(user) {
  return {
    id: user.id,
    login_id: user.login_id,
    loginId: user.login_id,
    full_name: user.full_name,
    fullName: user.full_name,
    email: user.email,
    role: user.role,
    contact_id: user.contact_id,
    contactId: user.contact_id,
  };
}

async function login(req, res, next) {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (!email || !password) {
      throw badRequest("Email and password are required", { code: "CREDENTIALS_REQUIRED" });
    }

    if (!EMAIL_PATTERN.test(email)) {
      throw badRequest("Please provide a valid email address", { code: "INVALID_EMAIL" });
    }

    const user = await userModel.findByEmail(email);
    const passwordMatches = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);

    if (!user || !passwordMatches) {
      throw unauthorized("Invalid email or password", { code: "INVALID_CREDENTIALS" });
    }

    const payload = {
      id: user.id,
      login_id: user.login_id,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      contact_id: user.contact_id,
    };

    const token = jwt.sign(payload, getSecret(), {
      algorithm: "HS256",
      expiresIn: process.env.JWT_EXPIRES_IN || "8h",
      issuer: "urban-furniture",
    });

    res.json({
      token,
      token_type: "Bearer",
      expires_in: process.env.JWT_EXPIRES_IN || "8h",
      user: publicUser(user),
    });
  } catch (error) {
    next(error);
  }
}

async function me(req, res, next) {
  try {
    const user = await userModel.findById(req.user.id);
    if (!user) {
      throw notFound("User not found", { code: "USER_NOT_FOUND" });
    }
    res.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  login,
  me,
};
