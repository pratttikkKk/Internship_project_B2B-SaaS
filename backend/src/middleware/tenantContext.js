'use strict';
const { resolveTenant } = require('../services/tenantResolver');
const { getTenantConnection } = require('../db/tenantConnectionManager');

/**
 * Resolves the tenant and attaches:
 *   req.tenant -> safe tenant info (no dbName)
 *   req.db     -> Mongoose connection bound to that tenant's database
 */
async function tenantContext(req, res, next) {
  try {
    const t = await resolveTenant(req);
    const conn = getTenantConnection({ slug: t.slug, dbName: t.dbName });
    // dbName is kept on a non-enumerable property so it never serialises into a response.
    req.tenant = Object.freeze({ ...t.safe });
    Object.defineProperty(req, 'tenantDbName', { value: t.dbName, enumerable: false });
    req.db = conn;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = tenantContext;
