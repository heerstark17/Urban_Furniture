const service = require("../services/journalService");
function parseId(value) { const id = Number(value); if (!Number.isInteger(id) || id <= 0) { const error = new Error("Invalid journal ID"); error.statusCode = 400; throw error; } return id; }
function errorStatus(error) { return error.message === "Journal not found" ? 404 : error.message === "Invalid journal ID" ? 400 : 400; }
async function list(req, res, next) { try { res.json(await service.getJournals()); } catch (error) { next(error); } }
async function get(req, res, next) { try { res.json(await service.getJournal(parseId(req.params.id))); } catch (error) { next(error); } }
async function create(req, res, next) { try { res.status(201).json(await service.createJournal(req.body)); } catch (error) { next(error); } }
async function update(req, res, next) { try { res.json(await service.updateJournal(parseId(req.params.id), req.body)); } catch (error) { next(error); } }
async function remove(req, res, next) { try { res.json({ message: "Journal deactivated successfully", journal: await service.deleteJournal(parseId(req.params.id)) }); } catch (error) { next(error); } }
module.exports = { list, get, create, update, remove };
