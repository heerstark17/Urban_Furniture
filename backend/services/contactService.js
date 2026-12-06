const contactModel = require("../models/contactModel");
const { badRequest, notFound, conflict } = require("../utils/httpError");

const VALID_CONTACT_TYPES = ["customer", "vendor", "both"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeOptional(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed === "" ? null : trimmed;
}

function validateContactData(data = {}) {
  const name = String(data.name ?? "").trim();
  const contactType = String(data.contactType ?? "").trim().toLowerCase();

  if (!name) throw badRequest("Name is required", { code: "CONTACT_NAME_REQUIRED" });
  if (name.length > 150) throw badRequest("Name must be 150 characters or fewer");
  if (!VALID_CONTACT_TYPES.includes(contactType)) {
    throw badRequest("contactType must be customer, vendor, or both", { code: "INVALID_CONTACT_TYPE" });
  }

  const email = normalizeOptional(data.email)?.toLowerCase() ?? null;
  if (email && !EMAIL_PATTERN.test(email)) {
    throw badRequest("Please provide a valid email address", { code: "INVALID_EMAIL" });
  }

  const phone = normalizeOptional(data.phone);
  if (phone && phone.length > 30) throw badRequest("Phone must be 30 characters or fewer");

  return {
    name,
    contactType,
    email,
    phone,
    city: normalizeOptional(data.city),
    state: normalizeOptional(data.state),
    pincode: normalizeOptional(data.pincode),
    profileImageUrl: normalizeOptional(data.profileImageUrl),
  };
}

async function getAllContacts() {
  return contactModel.getAllContacts();
}

async function getContactById(id) {
  const contact = await contactModel.getContactById(id);
  if (!contact) throw notFound("Contact not found", { code: "CONTACT_NOT_FOUND" });
  return contact;
}

async function assertEmailAvailable(email, excludeId = null) {
  if (!email) return;
  if (await contactModel.findByEmail(email, excludeId)) {
    throw conflict("A contact with this email address already exists", {
      code: "CONTACT_EMAIL_TAKEN",
    });
  }
}

async function createContact(data) {
  const contactData = validateContactData(data);
  await assertEmailAvailable(contactData.email);
  return contactModel.createContact(contactData);
}

async function updateContact(id, data) {
  await getContactById(id);
  const contactData = validateContactData(data);
  await assertEmailAvailable(contactData.email, id);
  return contactModel.updateContact(id, contactData);
}

async function deactivateContact(id) {
  const existingContact = await getContactById(id);
  if (!existingContact.is_active) {
    throw conflict("Contact is already inactive", { code: "CONTACT_ALREADY_INACTIVE" });
  }
  return contactModel.deactivateContact(id);
}

module.exports = {
  getAllContacts,
  getContactById,
  createContact,
  updateContact,
  deactivateContact,
};
