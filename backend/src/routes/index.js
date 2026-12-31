'use strict';
const express = require('express');
const config = require('../config/env');
const tenantContext = require('../middleware/tenantContext');
const { authenticate, requirePermission } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');
const { isDatabaseResponsive } = require('../db/masterConnection');
const asyncHandler = require('../utils/asyncHandler');
const users = require('../controllers/users.controller');
const companies = require('../controllers/companies.controller');
const auth = require('../controllers/auth.controller');
const roles = require('../controllers/roles.controller');
const invitations = require('../controllers/invitations.controller');
const branding = require('../controllers/branding.controller');

const router = express.Router();

const registerLimiter = createRateLimiter({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitRegisterMax,
  keyPrefix: 'register',
});

const inviteAcceptLimiter = createRateLimiter({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitInviteAcceptMax,
  keyPrefix: 'invite-accept',
});

// Public, tenant-agnostic.
router.get('/health', asyncHandler(async (req, res) => {
  const db = (await isDatabaseResponsive()) ? 'connected' : 'disconnected';
  res.status(db === 'connected' ? 200 : 503).json({ success: db === 'connected', data: { status: db === 'connected' ? 'ok' : 'degraded', database: db } });
}));

// Platform-level (no tenant context): creates a new tenant. Gated by ALLOW_TENANT_PROVISIONING.
router.post('/companies/register', registerLimiter, asyncHandler(companies.registerCompany));

// Everything below requires a resolved, active tenant.
// Public, so only what a login page needs. Signed-in people get the plan and company details from /auth/me.
router.get('/tenant', tenantContext, (req, res) => {
  const { id, name, slug, status, branding } = req.tenant;
  res.json({ success: true, data: { id, name, slug, status, branding } });
});
// Branding is read via GET /api/tenant; only owners (branding.manage) may change it.
router.patch('/tenant/branding', tenantContext, authenticate, requirePermission('branding.manage'), asyncHandler(branding.updateBranding));
// Failed logins are limited inside the controller, where the outcome is known.
router.post('/auth/login', tenantContext, asyncHandler(auth.login));
router.get('/auth/me', tenantContext, authenticate, auth.me);
// No permission needed: it only ever changes the caller's own password.
router.post('/auth/password', tenantContext, authenticate, asyncHandler(auth.changePassword));

router.get('/users', tenantContext, authenticate, requirePermission('users.read'), asyncHandler(users.listUsers));
router.post('/users', tenantContext, authenticate, requirePermission('users.create'), asyncHandler(users.createUser));
router.get('/users/:id', tenantContext, authenticate, requirePermission('users.read'), asyncHandler(users.getUser));
router.patch('/users/:id', tenantContext, authenticate, requirePermission('users.update'), asyncHandler(users.updateUser));
router.delete('/users/:id', tenantContext, authenticate, requirePermission('users.delete'), asyncHandler(users.deleteUser));

router.get('/permissions', tenantContext, authenticate, requirePermission('roles.read'), roles.listPermissions);
router.get('/roles', tenantContext, authenticate, requirePermission('roles.read'), asyncHandler(roles.listRoles));
router.post('/roles', tenantContext, authenticate, requirePermission('roles.manage'), asyncHandler(roles.createRole));
router.get('/roles/:name', tenantContext, authenticate, requirePermission('roles.read'), asyncHandler(roles.getRole));
router.patch('/roles/:name', tenantContext, authenticate, requirePermission('roles.manage'), asyncHandler(roles.updateRole));
router.delete('/roles/:name', tenantContext, authenticate, requirePermission('roles.manage'), asyncHandler(roles.deleteRole));

router.get('/invitations', tenantContext, authenticate, requirePermission('users.create'), asyncHandler(invitations.listInvitations));
router.post('/invitations', tenantContext, authenticate, requirePermission('users.create'), asyncHandler(invitations.createInvitation));
router.delete('/invitations/:id', tenantContext, authenticate, requirePermission('users.create'), asyncHandler(invitations.revokeInvitation));
// Public: the invited person has no account yet. The token in the body is what authorises them.
router.post('/invitations/accept', tenantContext, inviteAcceptLimiter, asyncHandler(invitations.acceptInvitation));

module.exports = router;
