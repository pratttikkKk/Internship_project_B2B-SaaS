'use strict';
const AppError = require('../utils/AppError');
const { getRoleModel, ALL_PERMISSIONS, OWNER_ONLY_PERMISSIONS, BUILT_IN_ROLES } = require('../models/role.model');
const { getUserModel } = require('../models/user.model');

function assertCanGrantPermissions(actorPermissions, requestedPermissions) {
  if (!Array.isArray(requestedPermissions)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'permissions must be an array');
  }
  for (const perm of requestedPermissions) {
    if (!ALL_PERMISSIONS.includes(perm)) {
      throw new AppError(400, 'VALIDATION_ERROR', `Unknown permission: ${perm}`);
    }
    // Custom roles can never carry owner-only permissions, whoever is asking.
    if (OWNER_ONLY_PERMISSIONS.includes(perm)) {
      throw new AppError(403, 'PERMISSION_NOT_GRANTABLE', `Permission is reserved for the owner role: ${perm}`);
    }
    if (!actorPermissions.includes(perm)) {
      throw new AppError(403, 'FORBIDDEN', `Cannot grant permission you do not possess: ${perm}`);
    }
  }
}

const systemRoleError = () => new AppError(403, 'SYSTEM_ROLE', 'System roles cannot be modified or deleted');

/** Built-in names are protected even in tenants that have no stored role document for them. */
function assertNotBuiltIn(roleName) {
  if (BUILT_IN_ROLES.includes(roleName)) throw systemRoleError();
}

async function findCustomRole(Role, roleName) {
  const role = await Role.findOne({ name: roleName });
  if (!role) throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found');
  if (role.isSystem) throw systemRoleError();
  return role;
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
  if (BUILT_IN_ROLES.includes(name.trim().toLowerCase())) {
    throw new AppError(400, 'ROLE_RESERVED', 'This role name is reserved');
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
  assertNotBuiltIn(roleName);
  const { permissions } = req.body || {};
  assertCanGrantPermissions(req.user.permissions, permissions);

  const Role = getRoleModel(req.db);
  const existing = await findCustomRole(Role, roleName);
  const role = await Role.findOneAndUpdate(
    { _id: existing._id, isSystem: { $ne: true } },
    { $set: { permissions: [...new Set(permissions)] } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!role) throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found');
  res.json({ success: true, data: role });
}

async function deleteRole(req, res) {
  const roleName = String(req.params.name || '').trim().toLowerCase();
  assertNotBuiltIn(roleName);

  const Role = getRoleModel(req.db);
  const role = await findCustomRole(Role, roleName);
  // Same anti-escalation rule as create/update: you cannot remove a role more powerful than you.
  const beyondActor = role.permissions.filter((p) => !req.user.permissions.includes(p));
  if (beyondActor.length) {
    throw new AppError(403, 'FORBIDDEN', 'Cannot delete a role with permissions you do not possess');
  }
  const assigned = await getUserModel(req.db).countDocuments({ role: roleName });
  if (assigned > 0) {
    throw new AppError(409, 'ROLE_IN_USE', 'This role is still assigned to users');
  }
  const result = await Role.deleteOne({ _id: role._id, isSystem: { $ne: true } });
  if (!result.deletedCount) throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found');
  res.json({ success: true, data: { name: roleName } });
}

module.exports = { listRoles, createRole, updateRole, deleteRole };
