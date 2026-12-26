'use strict';
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { getTenantsCollection } = require('../db/masterConnection');
const { validateBrandingUpdate } = require('../utils/validators');

const PATH_NOT_VIABLE = 28; // MongoDB error code

/**
 * PATCH /api/tenant/branding
 *
 * Branding is read through GET /api/tenant (the existing frontend contract); this
 * endpoint only updates it. The tenant record is chosen from req.tenant, which comes
 * from the hostname resolution in tenantContext, never from the request body. Only
 * branding.* fields and updatedAt are written; dbName, slug and status are untouched.
 */
async function updateBranding(req, res) {
  const { set, unset } = validateBrandingUpdate(req.body);

  if (!mongoose.isValidObjectId(req.tenant.id)) {
    throw new AppError(500, 'TENANT_MISCONFIGURED', 'Tenant configuration is invalid');
  }

  const update = { $set: { updatedAt: new Date() } };
  for (const [field, value] of Object.entries(set)) update.$set[`branding.${field}`] = value;
  if (unset.length) update.$unset = Object.fromEntries(unset.map((field) => [`branding.${field}`, '']));

  const tenants = getTenantsCollection();
  const filter = { _id: new mongoose.Types.ObjectId(req.tenant.id), slug: req.tenant.slug, status: 'active' };
  const save = () => tenants.findOneAndUpdate(filter, update, { returnDocument: 'after', projection: { _id: 0, branding: 1 } });
  let updated;
  try {
    updated = await save();
  } catch (err) {
    if (err.code !== PATH_NOT_VIABLE) throw err;
    // The record holds "branding: null", and a field cannot be set inside null.
    await tenants.updateOne({ ...filter, branding: { $type: 'null' } }, { $set: { branding: {} } });
    updated = await save();
  }
  if (!updated) throw new AppError(404, 'TENANT_NOT_FOUND', 'Tenant not found');

  res.json({ success: true, data: updated.branding || {} });
}

module.exports = { updateBranding };
