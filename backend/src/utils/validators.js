'use strict';
const mongoose = require('mongoose');
const AppError = require('./AppError');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const { USER_ROLES } = require('../models/user.model');

const USER_FIELDS = new Set(['name', 'email', 'status', 'role', 'password']);
const USER_UPDATE_FIELDS = USER_FIELDS;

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
  if (body.role !== undefined && !USER_ROLES.includes(body.role)) {
    errors.push({ field: 'role', message: `role must be one of: ${USER_ROLES.join(', ')}` });
  }
  // The administrator sets the employee's initial password; it is hashed by the controller.
  const pwProblem = passwordProblem(body.password);
  if (pwProblem) errors.push({ field: 'password', message: pwProblem });
  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', errors);

  const out = { name: name.trim(), email: email.trim().toLowerCase(), password: body.password };
  if (status) out.status = status;
  if (body.role !== undefined) out.role = body.role;
  return out;
}

/**
 * Validates PATCH /api/users/:id. Every field is optional but at least one is required;
 * unknown fields (passwordHash, tenantId, dbName, _id, ...) are rejected.
 */
function validateUpdateUser(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }
  const keys = Object.keys(body);
  const errors = keys.filter((k) => !USER_UPDATE_FIELDS.has(k))
    .map((k) => ({ field: k, message: 'Field is not allowed' }));
  if (!keys.length) errors.push({ field: 'body', message: 'At least one field must be provided' });

  const { name, email, status, role, password } = body;
  if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 100)) {
    errors.push({ field: 'name', message: 'name must be 1-100 characters' });
  }
  if (email !== undefined && (typeof email !== 'string' || !EMAIL_RE.test(email.trim()) || email.length > 254)) {
    errors.push({ field: 'email', message: 'A valid email is required' });
  }
  if (status !== undefined && !['active', 'inactive'].includes(status)) {
    errors.push({ field: 'status', message: "status must be 'active' or 'inactive'" });
  }
  if (role !== undefined && !USER_ROLES.includes(role)) {
    errors.push({ field: 'role', message: `role must be one of: ${USER_ROLES.join(', ')}` });
  }
  if (password !== undefined) {
    const pwProblem = passwordProblem(password);
    if (pwProblem) errors.push({ field: 'password', message: pwProblem });
  }
  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', errors);

  const out = {};
  if (name !== undefined) out.name = name.trim();
  if (email !== undefined) out.email = email.trim().toLowerCase();
  if (status !== undefined) out.status = status;
  if (role !== undefined) out.role = role;
  if (password !== undefined) out.password = password;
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

module.exports = { validateCreateUser, validateUpdateUser, validateObjectId, validatePagination, validateCompanyRegistration };
