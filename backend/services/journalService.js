const model = require("../models/journalModel");
const { badRequest, notFound, conflict } = require("../utils/httpError");

const TYPES = ["sales", "purchase", "bank", "cash"];
const EXPECTED_ACCOUNT_TYPES = {
  sales: "asset",
  purchase: "liability",
  bank: "asset",
  cash: "asset",
};

function normalize(data = {}) {
  const journalName = String(data.journalName ?? "").trim();
  const journalType = String(data.journalType ?? "").trim().toLowerCase();
  const defaultAccountId = Number(data.defaultAccountId);

  if (!journalName) throw badRequest("Journal name is required", { code: "JOURNAL_NAME_REQUIRED" });
  if (journalName.length > 100) throw badRequest("Journal name must be 100 characters or fewer");
  if (!TYPES.includes(journalType)) {
    throw badRequest("Journal type must be sales, purchase, bank, or cash", { code: "INVALID_JOURNAL_TYPE" });
  }
  if (!Number.isInteger(defaultAccountId) || defaultAccountId <= 0) {
    throw badRequest("Default account is required", { code: "JOURNAL_ACCOUNT_REQUIRED" });
  }

  return { journalName, journalType, defaultAccountId };
}

async function validate(data) {
  const account = await model.getActiveAccountById(data.defaultAccountId);
  if (!account) throw notFound("Default account not found or inactive");
  const expected = EXPECTED_ACCOUNT_TYPES[data.journalType];
  if (expected && account.account_type !== expected) {
    throw badRequest(`A ${data.journalType} journal must use an ${expected} default account`);
  }
}

async function getJournals() {
  return model.getAllJournals();
}

async function getJournal(id) {
  const item = await model.getJournalById(id);
  if (!item) throw notFound("Journal not found", { code: "JOURNAL_NOT_FOUND" });
  return item;
}

async function createJournal(data) {
  const journalData = normalize(data);
  await validate(journalData);
  return model.createJournal(journalData);
}

async function updateJournal(id, data) {
  const existing = await getJournal(id);
  const journalData = normalize({
    journalName: data.journalName ?? existing.journal_name,
    journalType: data.journalType ?? existing.journal_type,
    defaultAccountId: data.defaultAccountId ?? existing.default_account_id,
  });
  await validate(journalData);
  return model.updateJournal(id, journalData);
}

async function deleteJournal(id) {
  const journal = await getJournal(id);
  if (!journal.is_active) throw conflict("Journal is already inactive");
  return model.deactivateJournal(id);
}

module.exports = {
  getJournals,
  getJournal,
  createJournal,
  updateJournal,
  deleteJournal,
};
