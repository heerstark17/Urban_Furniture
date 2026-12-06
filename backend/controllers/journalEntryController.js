const service = require("../services/journalEntryService");

function parseId(value, label) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) { const error = new Error(`Invalid ${label} ID`); error.statusCode = 400; throw error; }
  return id;
}
function writeError(next, error) {
  next(error);
}
async function list(req, res, next) { try { res.json(await service.getJournalEntries()); } catch (error) { writeError(next, error); } }
async function get(req, res, next) { try { res.json(await service.getJournalEntry(parseId(req.params.id, "journal entry"))); } catch (error) { writeError(next, error); } }
async function create(req, res, next) { try { res.status(201).json(await service.createJournalEntry(req.body, req.user.id)); } catch (error) { writeError(next, error); } }
async function update(req, res, next) { try { res.json(await service.updateJournalEntry(parseId(req.params.id, "journal entry"), req.body, req.user.id)); } catch (error) { writeError(next, error); } }
async function remove(req, res, next) { try { res.json({ message: "Journal entry deleted successfully", journalEntry: await service.deleteJournalEntry(parseId(req.params.id, "journal entry")) }); } catch (error) { writeError(next, error); } }
async function listLines(req, res, next) { try { res.json(await service.getLines(parseId(req.params.journalEntryId, "journal entry"))); } catch (error) { writeError(next, error); } }
async function getLine(req, res, next) { try { res.json(await service.getLine(parseId(req.params.journalEntryId, "journal entry"), parseId(req.params.id, "journal entry line"))); } catch (error) { writeError(next, error); } }
async function createLine(req, res, next) { try { res.status(201).json(await service.createLine(parseId(req.params.journalEntryId, "journal entry"), req.body)); } catch (error) { writeError(next, error); } }
async function updateLine(req, res, next) { try { res.json(await service.updateLine(parseId(req.params.journalEntryId, "journal entry"), parseId(req.params.id, "journal entry line"), req.body)); } catch (error) { writeError(next, error); } }
async function removeLine(req, res, next) { try { res.json({ message: "Journal entry line deleted successfully", journalEntryLine: await service.deleteLine(parseId(req.params.journalEntryId, "journal entry"), parseId(req.params.id, "journal entry line")) }); } catch (error) { writeError(next, error); } }
module.exports = { list, get, create, update, remove, listLines, getLine, createLine, updateLine, removeLine };
