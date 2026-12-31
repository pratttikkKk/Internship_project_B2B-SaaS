'use strict';
const AppError = require('../utils/AppError');
const {
  getRoleModel, ALL_PERMISSIONS, PERMISSION_DESCRIPTIONS, OWNER_ONLY_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, BUILT_IN_ROLES,
} = require('../models/role.model');
const { getUserModel } = require('../models/user.model');
const { getInvitationModel } = require('../models/invitation.model');
const { withRoleLock } = require('../services/ownerLock');
const { hasPermission, hasAllPermissions } = require('../services/permissionEngine');

function assertCanGrantPermissions(actorPermissions, requestedPermissions) {
  if (!Array.isArray(requestedPermissions)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'permissions must be an array');
  }
  for (const perm of requestedPermissions) {
    if (typeof perm !== 'string') throw new AppError(400, 'VALIDATION_ERROR', 'Each permission must be a string');
    if (!ALL_PERMISSIONS.includes(perm)) {
      throw new AppError(400, 'VALIDATION_ERROR', `Unknown permission: ${perm}`);
    }
    // Custom roles can never carry owner-only permissions, whoever is asking.
    if (OWNER_ONLY_PERMISSIONS.includes(perm)) {
      throw new AppError(403, 'PERMISSION_NOT_GRANTABLE', `Permission is reserved for the owner role: ${perm}`);
    }
    if (!hasPermission(actorPermissions, perm)) {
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

/** Anti-escalation: nobody may change or remove a role that is more powerful than their own. */
function assertCoversRole(req, role, action) {
  if (!hasAllPermissions(req.user.permissions, role.permissions)) {
    throw new AppError(403, 'FORBIDDEN', `Cannot ${action} a role with permissions you do not possess`);
  }
}

function listPermissions(req, res) {
  const data = ALL_PERMISSIONS.map((name) => ({
    name,
    description: PERMISSION_DESCRIPTIONS[name],
    ownerOnly: OWNER_ONLY_PERMISSIONS.includes(name),
  }));
  res.json({ success: true, data });
}

async function listRoles(req, res) {
  const Role = getRoleModel(req.db);
  const roles = await Role.find().sort({ name: 1 });
  res.json({ success: true, data: roles });
}

async function getRole(req, res) {
  const name = String(req.params.name || '').trim().toLowerCase();
  const role = await getRoleModel(req.db).findOne({ name });
  // Older tenants have no stored document for the built-in roles, but users hold them all the same.
  if (!role && !BUILT_IN_ROLES.includes(name)) throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found');
  res.json({ success: true, data: role || { name, permissions: DEFAULT_ROLE_PERMISSIONS[name], isSystem: true } });
}

async function createRole(req, res) {
  const { name, permissions = [] } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 50) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Role name must be 2-50 characters');
  }
  // Browsers resolve /api/roles/.. to /api/, so this role could never be opened or deleted.
  if (name.trim() === '..') throw new AppError(400, 'VALIDATION_ERROR', 'Role name must not be ".."');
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
  const role = await withRoleLock(req.db, async () => {
    const existing = await findCustomRole(Role, roleName);
    assertCoversRole(req, existing, 'modify');
    return Role.findOneAndUpdate(
      { _id: existing._id, isSystem: { $ne: true } },
      { $set: { permissions: [...new Set(permissions)] } },
      { returnDocument: 'after', runValidators: true }
    );
  });
  if (!role) throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found');
  res.json({ success: true, data: role });
}

async function deleteRole(req, res) {
  const roleName = String(req.params.name || '').trim().toLowerCase();
  assertNotBuiltIn(roleName);

  const Role = getRoleModel(req.db);
  const result = await withRoleLock(req.db, async () => {
    const role = await findCustomRole(Role, roleName);
    assertCoversRole(req, role, 'delete');
    if (await getUserModel(req.db).exists({ role: roleName })) {
      throw new AppError(409, 'ROLE_IN_USE', 'This role is still assigned to users');
    }
    // Inviting someone to a custom role takes the same lock, so none can appear after this check.
    if (await getInvitationModel(req.db).exists({ role: roleName, expiresAt: { $gt: new Date() } })) {
      throw new AppError(409, 'ROLE_IN_USE', 'This role is still offered in an open invitation');
    }
    return Role.deleteOne({ _id: role._id, isSystem: { $ne: true } });
  });
  if (!result.deletedCount) throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found');
  res.json({ success: true, data: { name: roleName } });
}

module.exports = { listPermissions, listRoles, getRole, createRole, updateRole, deleteRole };
