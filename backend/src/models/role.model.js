'use strict';
const mongoose = require('mongoose');

const ALL_PERMISSIONS = Object.freeze([
  'users.read',
  'users.create',
  'users.update',
  'users.delete',
  'roles.read',
  'roles.manage',
  'branding.manage',
]);

/** What each permission allows, for people choosing permissions. One entry per ALL_PERMISSIONS. */
const PERMISSION_DESCRIPTIONS = Object.freeze({
  'users.read': 'List and view users',
  'users.create': 'Create users',
  'users.update': 'Edit users (name, email, status, role, password)',
  'users.delete': 'Delete users',
  'roles.read': 'List roles',
  'roles.manage': 'Create, edit and delete custom roles',
  'branding.manage': 'Change the workspace branding',
});

/**
 * Permissions only the built-in owner role may hold. They can never be granted to a
 * custom role, so "owner-only" stays true even once custom roles become assignable.
 */
const OWNER_ONLY_PERMISSIONS = Object.freeze(['branding.manage']);

const DEFAULT_ROLE_PERMISSIONS = Object.freeze({
  // Explicit list, not [...ALL_PERMISSIONS]: a permission added later reaches owners
  // only when someone deliberately adds it here.
  owner: [
    'users.read',
    'users.create',
    'users.update',
    'users.delete',
    'roles.read',
    'roles.manage',
    'branding.manage',
  ],
  admin: ['users.read', 'users.create', 'users.update', 'users.delete', 'roles.read'],
  member: ['users.read'],
});

const roleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, lowercase: true, minlength: 2, maxlength: 50 },
    permissions: {
      type: [String],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.every((p) => ALL_PERMISSIONS.includes(p)),
        message: 'Invalid permission',
      },
    },
    isSystem: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'roles', strict: 'throw', versionKey: false }
);

roleSchema.index({ name: 1 }, { unique: true });

roleSchema.set('toJSON', {
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    return ret;
  },
});

function getRoleModel(conn) {
  if (!conn || typeof conn.model !== 'function') throw new Error('A tenant connection is required');
  return conn.models.Role || conn.model('Role', roleSchema);
}

/** Built-in role names: reserved, never creatable, modifiable or deletable through the API. */
const BUILT_IN_ROLES = Object.freeze(Object.keys(DEFAULT_ROLE_PERMISSIONS));

/** Effective permissions of a role: the tenant's stored role first, then the built-in defaults. */
async function getRolePermissions(Role, roleName) {
  const doc = await Role.findOne({ name: roleName });
  return doc ? [...doc.permissions] : [...(DEFAULT_ROLE_PERMISSIONS[roleName] || [])];
}

/**
 * Makes sure the built-in roles (owner, admin, member) exist in a tenant database.
 * Idempotent and race-safe: only missing roles are inserted, existing ones are never overwritten.
 */
async function ensureDefaultRoles(Role) {
  for (const [name, permissions] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    await Role.updateOne(
      { name },
      { $setOnInsert: { permissions: [...permissions], isSystem: true } },
      { upsert: true }
    );
  }
  return Object.keys(DEFAULT_ROLE_PERMISSIONS);
}

module.exports = {
  getRoleModel,
  getRolePermissions,
  ensureDefaultRoles,
  ALL_PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
  OWNER_ONLY_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  BUILT_IN_ROLES,
};
