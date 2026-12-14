'use strict';
const mongoose = require('mongoose');
const AppError = require('./AppError');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USER_FIELDS = new Set(['name', 'email', 'status']);

function validateCreateUser(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }
  const errors = [];
  const unknown = Object.keys(body).filter((k) => !USER_FIELDS.has(k));
  // Explicitly reject tenant-routing fields so clients can't think they work.
  unknown.forEach((k) => errors.push({ field: k, message: 'Field is not allowed' }));

  const { name, email, status } = body;
  if (typeof name !== 'string' || !name.trim()) errors.push({ field: 'name', message: 'name is required' });
  else if (name.trim().length > 100) errors.push({ field: 'name', message: 'name must be at most 100 characters' });

  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim()) || email.length > 254) {
    errors.push({ field: 'email', message: 'A valid email is required' });
  }
  if (status !== undefined && !['active', 'inactive'].includes(status)) {
    errors.push({ field: 'status', message: "status must be 'active' or 'inactive'" });
  }
  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', errors);

  const out = { name: name.trim(), email: email.trim().toLowerCase() };
  if (status) out.status = status;
  return out;
}

function validateObjectId(id) {
  if (!mongoose.isValidObjectId(id) || String(new mongoose.Types.ObjectId(id)) !== id) {
    throw new AppError(400, 'INVALID_ID', 'Invalid user id');
  }
  return id;
}

function validatePagination(query) {
  const limit = query.limit === undefined ? 50 : Number(query.limit);
  const skip = query.skip === undefined ? 0 : Number(query.skip);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError(400, 'VALIDATION_ERROR', 'limit must be an integer between 1 and 100');
  }
  if (!Number.isInteger(skip) || skip < 0) throw new AppError(400, 'VALIDATION_ERROR', 'skip must be a non-negative integer');
  return { limit, skip };
}

const { RESERVED_SLUGS } = require('./tenantNaming');

const REGISTRATION_FIELDS = new Set(['companyName', 'slug', 'adminName', 'adminEmail', 'password']);
// Registration is stricter than resolution: 3-40 chars keeps "tenant_<slug>" well inside
// MongoDB's database-name limit; no leading/trailing or doubled hyphens.
const REGISTRATION_SLUG_RE = /^[a-z0-9](?:[a-z0-9]|-(?!-)){1,38}[a-z0-9]$/;

function passwordProblem(pw) {
  if (typeof pw !== 'string' || !pw) return 'password is required';
  if (pw.length < 12) return 'password must be at least 12 characters';
  if (pw.length > 128) return 'password must be at most 128 characters';
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(pw)).length;
  if (classes < 3) return 'password must contain at least 3 of: lowercase, uppercase, digit, symbol';
  return null;
}

/**
 * Validates POST /api/companies/register. Returns normalised values.
 * Database names and connection strings are never accepted from the client:
 * any field outside the allow-list is rejected.
 */
function validateCompanyRegistration(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }
  const errors = [];
  Object.keys(body).filter((k) => !REGISTRATION_FIELDS.has(k))
    .forEach((k) => errors.push({ field: k, message: 'Field is not allowed' }));

  const { companyName, slug, adminName, adminEmail, password } = body;
  if (typeof companyName !== 'string' || companyName.trim().length < 2 || companyName.trim().length > 100) {
    errors.push({ field: 'companyName', message: 'companyName must be 2-100 characters' });
  }
  const normSlug = typeof slug === 'string' ? slug.trim().toLowerCase() : '';
  if (!REGISTRATION_SLUG_RE.test(normSlug)) {
    errors.push({ field: 'slug', message: 'slug must be 3-40 lowercase letters, digits or single hyphens, starting and ending with a letter or digit' });
  }
  if (typeof adminName !== 'string' || !adminName.trim() || adminName.trim().length > 100) {
    errors.push({ field: 'adminName', message: 'adminName must be 1-100 characters' });
  }
  if (typeof adminEmail !== 'string' || !EMAIL_RE.test(adminEmail.trim()) || adminEmail.length > 254) {
    errors.push({ field: 'adminEmail', message: 'A valid adminEmail is required' });
  }
  const pwProblem = passwordProblem(password);
  if (pwProblem) errors.push({ field: 'password', message: pwProblem });

  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', errors);
  if (RESERVED_SLUGS.has(normSlug)) throw new AppError(400, 'SLUG_RESERVED', 'This workspace address is reserved');

  return {
    companyName: companyName.trim(),
    slug: normSlug,
    adminName: adminName.trim(),
    adminEmail: adminEmail.trim().toLowerCase(),
    password,
  };
}

module.exports = { validateCreateUser, validateObjectId, validatePagination, validateCompanyRegistration };
