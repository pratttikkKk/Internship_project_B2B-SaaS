'use strict';
const config = require('../config/env');
const AppError = require('../utils/AppError');
const { getUserModel } = require('../models/user.model');
const { hashPassword, verifyPassword, UNMATCHABLE_HASH } = require('../utils/password');
const { validatePasswordChange } = require('../utils/validators');
const { createLoginThrottle } = require('../services/loginThrottle');
const { signToken } = require('../utils/jwt');

const loginThrottle = createLoginThrottle({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitLoginMax,
  ipMax: config.rateLimitLoginIpMax,
});

/** Returns the user, or null. Unknown, inactive and wrong-password all cost and answer the same. */
async function checkCredentials(db, email, password) {
  const user = await getUserModel(db).findOne({ email }).select('+passwordHash +tokenVersion');
  const valid = await verifyPassword(password, user?.passwordHash || UNMATCHABLE_HASH);
  return valid && user?.status === 'active' ? user : null;
}

/** Runs the check inside the failed-login limits; only wrong credentials are counted. */
async function throttledCheck(req, res, email, password) {
  let attempt;
  try {
    attempt = loginThrottle.begin({ tenantId: req.tenant.id, email, ip: req.ip });
  } catch (err) {
    if (err.retryAfterSec) res.set('Retry-After', String(err.retryAfterSec));
    throw err;
  }
  try {
    const user = await checkCredentials(req.db, email, password);
    if (user) attempt.succeed();
    else attempt.fail();
    return user;
  } finally {
    attempt.cancel(); // no effect once settled; frees the place if the check itself broke
  }
}

/** `user` must have been loaded with tokenVersion. */
const issueToken = (tenant, user) => signToken({
  sub: String(user._id),
  tenantId: tenant.id,
  tenantSlug: tenant.slug,
  role: user.role,
  tokenVersion: user.tokenVersion || 0,
});

async function login(req, res) {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
    throw new AppError(400, 'VALIDATION_ERROR', 'email and password are required');
  }

  const user = await throttledCheck(req, res, email.trim().toLowerCase(), password);
  if (!user) throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');

  res.json({
    success: true,
    data: {
      token: issueToken(req.tenant, user),
      user: user.toJSON(),
    },
  });
}

function me(req, res) {
  const { subscription, companyDetails } = req.tenant;
  res.json({ success: true, data: { ...req.user, workspace: { subscription, companyDetails } } });
}

/**
 * Lets any signed-in user change their own password. Asking for the current one keeps someone
 * who only has the session from taking over the account; guesses count as failed logins.
 */
async function changePassword(req, res) {
  const { currentPassword, newPassword } = validatePasswordChange(req.body);
  const user = await throttledCheck(req, res, req.user.email, currentPassword);
  // Not 401: the session is fine, and clients end the session on a 401.
  if (!user) throw new AppError(400, 'WRONG_PASSWORD', 'The current password is incorrect');

  const passwordHash = await hashPassword(newPassword);
  // tokenVersion moves on every password change and deactivation, so this writes only if neither
  // happened since the check. Raising it ends every session, including the one making this request.
  const updated = await getUserModel(req.db).findOneAndUpdate(
    { _id: req.user.id, tokenVersion: user.tokenVersion ?? null },
    { $set: { passwordHash }, $inc: { tokenVersion: 1 } },
    { returnDocument: 'after', runValidators: true }
  ).select('+tokenVersion');
  if (!updated) {
    throw new AppError(409, 'USER_CHANGED', 'Your account was changed by someone else. Please sign in again.');
  }
  res.json({ success: true, data: { token: issueToken(req.tenant, updated) } });
}

module.exports = { login, me, changePassword };
