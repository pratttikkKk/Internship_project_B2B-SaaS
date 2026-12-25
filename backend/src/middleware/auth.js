'use strict';
const AppError = require('../utils/AppError');
const { verifyToken } = require('../utils/jwt');
const { getUserModel } = require('../models/user.model');
const { getRoleModel, DEFAULT_ROLE_PERMISSIONS } = require('../models/role.model');

/**
 * Verifies Bearer JWT, binds it to the resolved tenant, and loads the user + permissions.
 */
async function authenticate(req, res, next) {
  try {
    if (!req.tenant || !req.db) {
      return next(new AppError(500, 'TENANT_CONTEXT_MISSING', 'Tenant context must be resolved before authentication'));
    }

    const header = req.get('authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) {
      return next(new AppError(401, 'AUTH_REQUIRED', 'Authentication token is required'));
    }

    const payload = verifyToken(match[1].trim());
    if (payload.tenantId !== req.tenant.id || payload.tenantSlug !== req.tenant.slug) {
      return next(new AppError(403, 'TENANT_MISMATCH', 'Token does not belong to this tenant'));
    }

    const User = getUserModel(req.db);
    const user = await User.findById(payload.sub).select('+tokenVersion');
    if (!user || user.status !== 'active') {
      return next(new AppError(401, 'AUTH_INVALID_USER', 'User account is not active'));
    }
    // A password change raises tokenVersion, which ends every session issued before it.
    if ((payload.tokenVersion || 0) !== (user.tokenVersion || 0)) {
      return next(new AppError(401, 'TOKEN_REVOKED', 'Your session has ended. Please sign in again.'));
    }

    const Role = getRoleModel(req.db);
    const roleDoc = await Role.findOne({ name: user.role });
    const permissions = roleDoc
      ? roleDoc.permissions
      : (DEFAULT_ROLE_PERMISSIONS[user.role] || []);

    req.user = Object.freeze({
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      permissions: Object.freeze([...permissions]),
    });
    next();
  } catch (err) {
    next(err);
  }
}

function requirePermission(permission) {
  return function permissionGuard(req, res, next) {
    if (!req.user) {
      return next(new AppError(401, 'AUTH_REQUIRED', 'Authentication is required'));
    }
    if (!req.user.permissions.includes(permission)) {
      return next(new AppError(403, 'FORBIDDEN', `Missing required permission: ${permission}`));
    }
    next();
  };
}

module.exports = { authenticate, requirePermission };
