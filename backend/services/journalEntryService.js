const { pool } = require("../config/db");
const model = require("../models/journalEntryModel");
const {
  parseId,
  parseDate,
  parseDecimal,
  optionalText,
  enumValue,
  requiredText,
} = require("../utils/validation");
const { badRequest, notFound, conflict } = require("../utils/httpError");

const STATUSES = ["draft", "posted", "cancelled"];
const SOURCE_TYPES = ["invoice", "bill", "payment", "manual"];

function normalizeEntry(data = {}, actorId, existing = null) {
  const sourceType = enumValue(
    data.sourceType ?? existing?.source_type,
    "Source type",
    SOURCE_TYPES,
    { fallback: "manual" },
  );
  const sourceId = parseId(
    data.sourceId === undefined ? existing?.source_id : data.sourceId,
    "Source",
  );

  if (sourceType !== "manual" && !sourceId) {
    throw badRequest("Source is required for invoice, bill, or payment entries");
  }

  const status = enumValue(
    data.status ?? existing?.status,
    "Status",
    STATUSES,
    { fallback: "draft" },
  );

  return {
    entryNumber: requiredText(
      data.entryNumber ?? existing?.entry_number,
      "Entry number",
      { maxLength: 50 },
    ),
    journalId: parseId(data.journalId ?? existing?.journal_id, "Journal", { required: true }),
    accountingDate: parseDate(
      data.accountingDate ?? existing?.accounting_date ?? new Date().toISOString().slice(0, 10),
      "Accounting date",
    ),
    reference: data.reference === undefined
      ? (existing?.reference ?? null)
      : optionalText(data.reference, { maxLength: 150 }),
    sourceType,
    sourceId: sourceType === "manual" ? null : sourceId,
    status,
    createdBy: parseId(existing?.created_by ?? actorId, "Created by", { required: true }),
  };
}

function normalizeLine(data = {}, existing = null) {
  const debit = parseDecimal(data.debit ?? existing?.debit ?? 0, "Debit", { min: 0 });
  const credit = parseDecimal(data.credit ?? existing?.credit ?? 0, "Credit", { min: 0 });

  if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0)) {
    throw badRequest("A journal entry line must have either a positive debit or a positive credit, but not both");
  }

  return {
    accountId: parseId(data.accountId ?? existing?.account_id, "Account", { required: true }),
    partnerId: parseId(data.partnerId === undefined ? existing?.partner_id : data.partnerId, "Partner"),
    analyticAccountId: parseId(
      data.analyticAccountId === undefined ? existing?.analytic_account_id : data.analyticAccountId,
      "Analytic account",
    ),
    description: data.description === undefined
      ? (existing?.description ?? null)
      : optionalText(data.description),
    debit,
    credit,
  };
}

async function validateEntry(data, db) {
  if (!(await model.activeJournal(data.journalId, db))) {
    throw notFound("Journal not found or inactive");
  }
  if (data.createdBy && !(await model.activeUser(data.createdBy, db))) {
    throw notFound("Created by user not found or inactive");
  }
  if (data.sourceId && !(await model.sourceExists(data.sourceType, data.sourceId, db))) {
    throw notFound(`${data.sourceType[0].toUpperCase()}${data.sourceType.slice(1)} source not found`);
  }
}

async function validateLine(data, db) {
  if (!(await model.activeAccount(data.accountId, db))) {
    throw notFound("Account not found or inactive");
  }
  if (data.analyticAccountId && !(await model.activeAnalyticAccount(data.analyticAccountId, db))) {
    throw notFound("Analytic account not found or inactive");
  }
  if (data.partnerId && !(await model.activeContact(data.partnerId, db))) {
    throw notFound("Partner not found or inactive");
  }
}

async function assertBalanced(journalEntryId, db = pool) {
  const totals = await model.calculateTotals(journalEntryId, db);
  const debit = Number(totals.total_debit);
  const credit = Number(totals.total_credit);
  if (Number(totals.line_count) === 0 || debit <= 0 || Math.abs(debit - credit) > 0.005) {
    throw badRequest("A posted journal entry must contain balanced debit and credit totals");
  }
}

function transition(existing, next) {
  if (existing === next) return;
  if (existing === "draft" && ["posted", "cancelled"].includes(next)) return;
  throw conflict(`Invalid journal entry status transition from ${existing} to ${next}`);
}

async function getJournalEntries() {
  return model.getAll();
}

async function getJournalEntry(journalEntryId) {
  const entry = await model.getById(journalEntryId);
  if (!entry) throw notFound("Journal entry not found", { code: "JOURNAL_ENTRY_NOT_FOUND" });
  return entry;
}

async function createJournalEntry(data, actorId) {
  const entryData = normalizeEntry(data, actorId);
  if (entryData.status !== "draft") {
    throw badRequest("Create journal entries as draft, add balanced lines, then post the entry");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await validateEntry(entryData, client);
    const entry = await model.create(entryData, client);
    await client.query("COMMIT");
    return entry;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function updateJournalEntry(journalEntryId, data, actorId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await model.getForUpdate(journalEntryId, client);
    if (!existing) throw notFound("Journal entry not found", 404);
    if (existing.status !== "draft") {
      throw conflict("Only draft journal entries can be modified");
    }

    const entryData = normalizeEntry(data, actorId, existing);
    transition(existing.status, entryData.status);
    await validateEntry(entryData, client);
    if (entryData.status === "posted") {
      await assertBalanced(journalEntryId, client);
    }

    const entry = await model.update(journalEntryId, entryData, client);
    await client.query("COMMIT");
    return entry;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function deleteJournalEntry(journalEntryId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const entry = await model.getForUpdate(journalEntryId, client);
    if (!entry) throw notFound("Journal entry not found", 404);
    if (entry.status !== "draft") {
      throw conflict("Only draft journal entries can be deleted");
    }
    const removed = await model.remove(journalEntryId, client);
    await client.query("COMMIT");
    return removed;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function editableEntry(journalEntryId, db) {
  const entry = await model.getForUpdate(journalEntryId, db);
  if (!entry) throw notFound("Journal entry not found", 404);
  if (entry.status !== "draft") {
    throw conflict("Only draft journal entry lines can be modified");
  }
  return entry;
}

async function getLines(journalEntryId) {
  await getJournalEntry(journalEntryId);
  return model.getLines(journalEntryId);
}

async function getLine(journalEntryId, lineId) {
  await getJournalEntry(journalEntryId);
  const line = await model.getLineById(journalEntryId, lineId);
  if (!line) throw notFound("Journal entry line not found for this journal entry");
  return line;
}

async function createLine(journalEntryId, data) {
  const lineData = normalizeLine(data);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await editableEntry(journalEntryId, client);
    await validateLine(lineData, client);
    const line = await model.createLine(journalEntryId, lineData, client);
    await client.query("COMMIT");
    return line;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function updateLine(journalEntryId, lineId, data) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await editableEntry(journalEntryId, client);
    const existing = await model.getLineById(journalEntryId, lineId, client);
    if (!existing) throw notFound("Journal entry line not found for this journal entry", 404);
    const lineData = normalizeLine(data, existing);
    await validateLine(lineData, client);
    const line = await model.updateLine(journalEntryId, lineId, lineData, client);
    await client.query("COMMIT");
    return line;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function deleteLine(journalEntryId, lineId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await editableEntry(journalEntryId, client);
    const line = await model.deleteLine(journalEntryId, lineId, client);
    if (!line) throw notFound("Journal entry line not found for this journal entry", 404);
    await client.query("COMMIT");
    return line;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  getJournalEntries,
  getJournalEntry,
  createJournalEntry,
  updateJournalEntry,
  deleteJournalEntry,
  getLines,
  getLine,
  createLine,
  updateLine,
  deleteLine,
  validateEntry,
  validateLine,
  assertBalanced,
};
