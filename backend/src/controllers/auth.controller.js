'use strict';
const AppError = require('../utils/AppError');
const { getUserModel } = require('../models/user.model');
const { verifyPassword } = require('../utils/password');
const { signToken } = require('../utils/jwt');

async function login(req, res) {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
    throw new AppError(400, 'VALIDATION_ERROR', 'email and password are required');
  }

  const User = getUserModel(req.db);
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash +tokenVersion');
  if (!user || user.status !== 'active' || !user.passwordHash) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const token = signToken({
    sub: String(user._id),
    tenantId: req.tenant.id,
    tenantSlug: req.tenant.slug,
    role: user.role,
    tokenVersion: user.tokenVersion || 0,
  });

  res.json({
    success: true,
    data: {
      token,
      user: user.toJSON(),
    },
  });
}

function me(req, res) {
  res.json({ success: true, data: req.user });
}

module.exports = { login, me };
