'use strict';
const AppError = require('../utils/AppError');
const { getUserModel } = require('../models/user.model');
const { validateCreateUser, validateObjectId, validatePagination } = require('../utils/validators');

async function listUsers(req, res) {
  const { limit, skip } = validatePagination(req.query);
  const User = getUserModel(req.db);
  const [items, total] = await Promise.all([
    User.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(),
  ]);
  res.json({ success: true, data: items, meta: { total, limit, skip } });
}

async function createUser(req, res) {
  const data = validateCreateUser(req.body);
  const User = getUserModel(req.db);
  if (req.tenant.subscription && Number.isInteger(req.tenant.subscription.maxUsers)) {
    const count = await User.countDocuments();
    if (count >= req.tenant.subscription.maxUsers) {
      throw new AppError(403, 'USER_LIMIT_REACHED', 'Subscription user limit reached');
    }
  }
  const user = await User.create(data);
  res.status(201).json({ success: true, data: user });
}

async function getUser(req, res) {
  const id = validateObjectId(req.params.id);
  const user = await getUserModel(req.db).findById(id);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  res.json({ success: true, data: user });
}

module.exports = { listUsers, createUser, getUser };
