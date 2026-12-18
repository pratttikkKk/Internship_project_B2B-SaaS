'use strict';
const AppError = require('../utils/AppError');
const { getRoleModel, ALL_PERMISSIONS } = require('../models/role.model');

function assertCanGrantPermissions(actorPermissions, requestedPermissions) {
  if (!Array.isArray(requestedPermissions)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'permissions must be an array');
  }
  for (const perm of requestedPermissions) {
    if (!ALL_PERMISSIONS.includes(perm)) {
      throw new AppError(400, 'VALIDATION_ERROR', `Unknown permission: ${perm}`);
    }
    if (!actorPermissions.includes(perm)) {
      throw new AppError(403, 'FORBIDDEN', `Cannot grant permission you do not possess: ${perm}`);
    }
  }
}

async function listRoles(req, res) {
  const Role = getRoleModel(req.db);
  const roles = await Role.find().sort({ name: 1 });
  res.json({ success: true, data: roles });
}

async function createRole(req, res) {
  const { name, permissions = [] } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 50) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Role name must be 2-50 characters');
  }
  assertCanGrantPermissions(req.user.permissions, permissions);

  const Role = getRoleModel(req.db);
  const role = await Role.create({
    name: name.trim().toLowerCase(),
    permissions: [...new Set(permissions)],
    isSystem: false,
  });
  res.status(201).json({ success: true, data: role });
}

async function updateRole(req, res) {
  const roleName = String(req.params.name || '').trim().toLowerCase();
  if (roleName === req.user.role) {
    throw new AppError(403, 'FORBIDDEN', 'You cannot modify your own role permissions');
  }
  const { permissions } = req.body || {};
  assertCanGrantPermissions(req.user.permissions, permissions);

  const Role = getRoleModel(req.db);
  const role = await Role.findOneAndUpdate(
    { name: roleName },
    { $set: { permissions: [...new Set(permissions)] } },
    { new: true, runValidators: true }
  );
  if (!role) throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found');
  res.json({ success: true, data: role });
}

module.exports = { listRoles, createRole, updateRole };
