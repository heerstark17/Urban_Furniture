const { badRequest } = require("./httpError");

function parseId(value, label = "ID", { required = false } = {}) {
  if (value === undefined || value === null || value === "") {
    if (required) throw badRequest(`${label} is required`, { code: "ID_REQUIRED" });
    return null;
  }
  const id = Number(value);
  if (!["string", "number"].includes(typeof value) || !Number.isSafeInteger(id) || id <= 0) {
    throw badRequest(`${label} must be a valid ID`, { code: "INVALID_ID" });
  }
  return id;
}

/**
 * Formats a Date using its local calendar components. Some drivers still hand
 * back DATE columns as local-midnight Date objects, so toISOString() would
 * shift the day backwards for timezones ahead of UTC (e.g. IST).
 */
function toLocalDateString(value) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDate(value, label = "Date", { required = true, allowNull = false } = {}) {
  if (value === undefined || value === null || value === "") {
    if (allowNull) return null;
    if (required) throw badRequest(`${label} is required`, { code: "DATE_REQUIRED" });
    return null;
  }

  let date;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw badRequest(`${label} must be a valid date`);
    date = toLocalDateString(value);
  } else {
    date = String(value).slice(0, 10);
  }

  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)
    || Number.isNaN(parsed.getTime())
    || parsed.toISOString().slice(0, 10) !== date) {
    throw badRequest(`${label} must be a valid date in YYYY-MM-DD format`, { code: "INVALID_DATE" });
  }

  return date;
}

function dateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : toLocalDateString(value);
  }
  return String(value).slice(0, 10);
}

function parseDecimal(value, label, { min = 0, max, decimals = 2, required = true } = {}) {
  if (value === undefined || value === null || value === "") {
    if (required) throw badRequest(`${label} is required`, { code: "NUMBER_REQUIRED" });
    return null;
  }
  const parsed = Number(value);
  if (!["string", "number"].includes(typeof value)
    || (typeof value === "string" && !value.trim())
    || !Number.isFinite(parsed)) throw badRequest(`${label} must be a number`);
  if (min !== undefined && parsed < min) {
    throw badRequest(`${label} must be ${min === 0 ? "zero or greater" : `greater than or equal to ${min}`}`);
  }
  if (max !== undefined && parsed > max) throw badRequest(`${label} must be ${max} or less`);
  return Number(parsed.toFixed(decimals));
}

function optionalText(value, { maxLength } = {}) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (maxLength && text.length > maxLength) {
    throw badRequest(`Value must be ${maxLength} characters or fewer`);
  }
  return text;
}

function enumValue(value, label, allowed, { fallback } = {}) {
  const candidate = String(value ?? fallback ?? "").trim().toLowerCase();
  if (!allowed.includes(candidate)) {
    throw badRequest(`${label} must be one of: ${allowed.join(", ")}`, { code: "INVALID_ENUM" });
  }
  return candidate;
}

function requiredText(value, label, { maxLength } = {}) {
  const text = String(value ?? "").trim();
  if (!text) throw badRequest(`${label} is required`, { code: "TEXT_REQUIRED" });
  if (maxLength && text.length > maxLength) {
    throw badRequest(`${label} must be ${maxLength} characters or fewer`);
  }
  return text;
}

module.exports = {
  parseId,
  parseDate,
  dateOnly,
  toLocalDateString,
  parseDecimal,
  optionalText,
  enumValue,
  requiredText,
};
