'use strict';
const mongoose = require('mongoose');
const AppError = require('./AppError');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const USER_FIELDS = new Set(['name', 'email', 'status', 'role', 'password']);
const USER_UPDATE_FIELDS = USER_FIELDS;

/** Role names are stored in lower case; every later check must see that same form. */
const normalizeRole = (role) => (typeof role === 'string' ? role.trim().toLowerCase() : '');
const isRoleName = (role) => role.length >= 2 && role.length <= 50;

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
  if (body.role !== undefined && !isRoleName(normalizeRole(body.role))) {
    errors.push({ field: 'role', message: 'role must be a role name of 2-50 characters' });
  }
  // The administrator sets the employee's initial password; it is hashed by the controller.
  const pwProblem = passwordProblem(body.password);
  if (pwProblem) errors.push({ field: 'password', message: pwProblem });
  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', errors);

  const out = { name: name.trim(), email: email.trim().toLowerCase(), password: body.password };
  if (status) out.status = status;
  if (body.role !== undefined) out.role = normalizeRole(body.role);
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
  if (role !== undefined && !isRoleName(normalizeRole(role))) {
    errors.push({ field: 'role', message: 'role must be a role name of 2-50 characters' });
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
  if (role !== undefined) out.role = normalizeRole(role);
  if (password !== undefined) out.password = password;
  return out;
}

const PASSWORD_CHANGE_FIELDS = new Set(['currentPassword', 'newPassword']);

/** Validates POST /api/auth/password. The account is always the signed-in one, never a field. */
function validatePasswordChange(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }
  const errors = Object.keys(body).filter((k) => !PASSWORD_CHANGE_FIELDS.has(k))
    .map((k) => ({ field: k, message: 'Field is not allowed' }));

  const { currentPassword, newPassword } = body;
  if (typeof currentPassword !== 'string' || !currentPassword) {
    errors.push({ field: 'currentPassword', message: 'Current password is required' });
  }
  const problem = passwordProblem(newPassword);
  if (problem) errors.push({ field: 'newPassword', message: `New ${problem}` });
  else if (newPassword === currentPassword) {
    errors.push({ field: 'newPassword', message: 'New password must be different from the current one' });
  }
  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', errors);
  return { currentPassword, newPassword };
}

const INVITATION_FIELDS = new Set(['email', 'role']);

/** Validates POST /api/invitations. */
function validateInvitation(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }
  const errors = Object.keys(body).filter((k) => !INVITATION_FIELDS.has(k))
    .map((k) => ({ field: k, message: 'Field is not allowed' }));

  const { email, role } = body;
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim()) || email.length > 254) {
    errors.push({ field: 'email', message: 'A valid email is required' });
  }
  if (role !== undefined && !isRoleName(normalizeRole(role))) {
    errors.push({ field: 'role', message: 'role must be a role name of 2-50 characters' });
  }
  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', errors);
  return { email: email.trim().toLowerCase(), role: role === undefined ? 'member' : normalizeRole(role) };
}

const ACCEPTANCE_FIELDS = new Set(['token', 'name', 'password']);

/** Validates POST /api/invitations/accept. Email and role come from the invitation, never from here. */
function validateInvitationAcceptance(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }
  const errors = Object.keys(body).filter((k) => !ACCEPTANCE_FIELDS.has(k))
    .map((k) => ({ field: k, message: 'Field is not allowed' }));

  const { token, name, password } = body;
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    errors.push({ field: 'token', message: 'A valid invitation token is required' });
  }
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
    errors.push({ field: 'name', message: 'name must be 1-100 characters' });
  }
  const pwProblem = passwordProblem(password);
  if (pwProblem) errors.push({ field: 'password', message: pwProblem });
  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', errors);
  return { token, name: name.trim(), password };
}

/** Invitation ids are SHA-256 hashes (see models/invitation.model.js). */
function validateInvitationId(id) {
  if (typeof id !== 'string' || !/^[0-9a-f]{64}$/.test(id)) {
    throw new AppError(400, 'INVALID_ID', 'Invalid invitation id');
  }
  return id;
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

// ---------------------------------------------------------------------------
// Branding (PATCH /api/tenant/branding)
// ---------------------------------------------------------------------------
const BRANDING_TEXT_LIMITS = Object.freeze({ logo: 40, welcomeMessage: 120, description: 200 });
const BRANDING_FIELDS = new Set(['primaryColor', 'logoUrl', ...Object.keys(BRANDING_TEXT_LIMITS)]);
const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
// Site-relative path served by the frontend, e.g. /logos/acme.svg. One leading slash only,
// a conservative character set (no %, \, ?, #, :, whitespace) and no "." or ".." segments.
const SITE_PATH_RE = /^\/[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*$/;
const LOGO_URL_MAX = 2048;

function logoUrlProblem(value) {
  if (value.length > LOGO_URL_MAX) return `logoUrl must be at most ${LOGO_URL_MAX} characters`;
  if (CONTROL_CHARS_RE.test(value) || /[\s\\]/.test(value)) {
    return 'logoUrl must not contain whitespace, control characters or backslashes';
  }
  if (value.startsWith('/')) {
    if (value.startsWith('//')) return 'logoUrl must not be protocol-relative';
    if (!SITE_PATH_RE.test(value) || value.split('/').some((seg) => seg === '.' || seg === '..')) {
      return 'logoUrl site path may only contain letters, digits and . _ ~ - / segments';
    }
    return null;
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    return 'logoUrl must be an https:// URL or a site path starting with /';
  }
  if (url.protocol !== 'https:') return 'logoUrl must use https';
  if (url.username || url.password) return 'logoUrl must not contain credentials';
  if (!url.hostname) return 'logoUrl must include a host';
  return null;
}

/**
 * Validates a partial branding update. Returns { set, unset }: fields to write and
 * fields to clear (sent as null). Unknown fields, including tenant-routing fields such
 * as dbName, slug, status or tenantId, are rejected.
 */
function validateBrandingUpdate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }
  const keys = Object.keys(body);
  const errors = keys.filter((k) => !BRANDING_FIELDS.has(k))
    .map((k) => ({ field: k, message: 'Field is not allowed' }));
  if (!keys.length) errors.push({ field: 'body', message: 'At least one branding field must be provided' });

  const set = {};
  const unset = [];
  for (const key of keys.filter((k) => BRANDING_FIELDS.has(k))) {
    const raw = body[key];
    if (raw === null) {
      unset.push(key);
      continue;
    }
    if (typeof raw !== 'string') {
      errors.push({ field: key, message: `${key} must be a string or null` });
      continue;
    }
    const value = raw.trim();
    if (key === 'primaryColor') {
      if (!HEX_COLOR_RE.test(value)) errors.push({ field: key, message: 'primaryColor must be a hex colour like #2563eb' });
      else set[key] = value.toLowerCase();
    } else if (key === 'logoUrl') {
      const problem = value ? logoUrlProblem(value) : 'logoUrl must not be empty (use null to clear it)';
      if (problem) errors.push({ field: key, message: problem });
      else set[key] = value;
    } else {
      const max = BRANDING_TEXT_LIMITS[key];
      if (!value) errors.push({ field: key, message: `${key} must not be empty (use null to clear it)` });
      else if (value.length > max) errors.push({ field: key, message: `${key} must be at most ${max} characters` });
      else if (CONTROL_CHARS_RE.test(value)) errors.push({ field: key, message: `${key} must not contain control characters` });
      else set[key] = value;
    }
  }
  if (errors.length) throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', errors);
  return { set, unset };
}

module.exports = {
  validateCreateUser,
  validateUpdateUser,
  validatePasswordChange,
  validateInvitation,
  validateInvitationAcceptance,
  validateInvitationId,
  validateObjectId,
  validatePagination,
  validateCompanyRegistration,
  validateBrandingUpdate,
};
