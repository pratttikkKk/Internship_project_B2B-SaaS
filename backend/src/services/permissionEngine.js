'use strict';
const { getRoleModel, getRolePermissions } = require('../models/role.model');

/** True only when `required` is exactly one of the granted permissions. */
function hasPermission(granted, required) {
  return Array.isArray(granted) && typeof required === 'string' && granted.includes(required);
}

/** True when every permission in `required` is granted (an empty list is trivially true). */
function hasAllPermissions(granted, required) {
  return Array.isArray(required) && required.every((p) => hasPermission(granted, p));
}

/** True when at least one permission in `required` is granted (an empty list is false). */
function hasAnyPermission(granted, required) {
  return Array.isArray(required) && required.some((p) => hasPermission(granted, p));
}

/** The permissions from `required` that are NOT granted, in order. */
function missingPermissions(granted, required) {
  if (!Array.isArray(required)) throw new TypeError('required must be an array');
  return required.filter((p) => !hasPermission(granted, p));
}

/** Effective permissions of a role name inside one tenant database (stored role first, then built-in defaults). */
function getEffectivePermissions(conn, roleName) {
  return getRolePermissions(getRoleModel(conn), roleName);
}

module.exports = {
  hasPermission,
  hasAllPermissions,
  hasAnyPermission,
  missingPermissions,
  getEffectivePermissions,
};