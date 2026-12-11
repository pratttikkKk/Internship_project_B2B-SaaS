'use strict';
const config = require('../config/env');
const AppError = require('../utils/AppError');
const { validateCompanyRegistration } = require('../utils/validators');
const { provisionTenant } = require('../services/tenantProvisioning');

async function registerCompany(req, res) {
  // Checked first: while disabled, nothing is validated against or written to the database.
  if (!config.allowTenantProvisioning) {
    throw new AppError(503, 'PROVISIONING_DISABLED', 'Company registration is currently disabled');
  }
  const input = validateCompanyRegistration(req.body);
  const result = await provisionTenant(input);
  res.status(201).json({ success: true, data: result });
}

module.exports = { registerCompany };
