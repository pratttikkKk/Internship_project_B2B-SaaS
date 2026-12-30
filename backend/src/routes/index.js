'use strict';
const express = require('express');
const mongoose = require('mongoose');
const config = require('../config/env');
const tenantContext = require('../middleware/tenantContext');
const { authenticate, requirePermission } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');
const asyncHandler = require('../utils/asyncHandler');
const users = require('../controllers/users.controller');
const companies = require('../controllers/companies.controller');
const auth = require('../controllers/auth.controller');
const roles = require('../controllers/roles.controller');
const branding = require('../controllers/branding.controller');
const usage = require('../controllers/usage.controller');

const router = express.Router();

const registerLimiter = createRateLimiter({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitRegisterMax,
  keyPrefix: 'register',
});

const loginLimiter = createRateLimiter({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitLoginMax,
  keyPrefix: 'login',
});

// Public, tenant-agnostic.
router.get('/health', (req, res) => {
  let db = 'disconnected';
  try {
    const { getMasterConnection } = require('../db/masterConnection');
    db = getMasterConnection().readyState === mongoose.STATES.connected ? 'connected' : 'disconnected';
  } catch { /* not connected */ }
  res.status(db === 'connected' ? 200 : 503).json({ success: db === 'connected', data: { status: db === 'connected' ? 'ok' : 'degraded', database: db } });
});

// Platform-level (no tenant context): creates a new tenant. Gated by ALLOW_TENANT_PROVISIONING.
router.post('/companies/register', registerLimiter, asyncHandler(companies.registerCompany));

// Everything below requires a resolved, active tenant.
router.get('/tenant', tenantContext, (req, res) => res.json({ success: true, data: req.tenant }));
// Branding is read via GET /api/tenant; only owners (branding.manage) may change it.
router.patch('/tenant/branding', tenantContext, authenticate, requirePermission('branding.manage'), asyncHandler(branding.updateBranding));
router.post('/auth/login', tenantContext, loginLimiter, asyncHandler(auth.login));
router.get('/auth/me', tenantContext, authenticate, auth.me);

router.get('/users', tenantContext, authenticate, requirePermission('users.read'), asyncHandler(users.listUsers));
router.post('/users', tenantContext, authenticate, requirePermission('users.create'), asyncHandler(users.createUser));
router.get('/users/:id', tenantContext, authenticate, requirePermission('users.read'), asyncHandler(users.getUser));
router.patch('/users/:id', tenantContext, authenticate, requirePermission('users.update'), asyncHandler(users.updateUser));
router.delete('/users/:id', tenantContext, authenticate, requirePermission('users.delete'), asyncHandler(users.deleteUser));

router.get('/roles', tenantContext, authenticate, requirePermission('roles.read'), asyncHandler(roles.listRoles));
router.post('/roles', tenantContext, authenticate, requirePermission('roles.manage'), asyncHandler(roles.createRole));
router.patch('/roles/:name', tenantContext, authenticate, requirePermission('roles.manage'), asyncHandler(roles.updateRole));
router.delete('/roles/:name', tenantContext, authenticate, requirePermission('roles.manage'), asyncHandler(roles.deleteRole));
router.get('/usage', tenantContext, authenticate, requirePermission('usage.read'), asyncHandler(usage.getUsage));
router.get('/usage/daily', tenantContext, authenticate, requirePermission('usage.read'), asyncHandler(usage.getUsageDaily));
router.get('/usage/endpoints', tenantContext, authenticate, requirePermission('usage.read'), asyncHandler(usage.getUsageEndpoints));

module.exports = router;
