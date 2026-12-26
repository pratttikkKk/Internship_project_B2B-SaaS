'use strict';
const config = require('../config/env');
const AppError = require('../utils/AppError');
const { getTenantsCollection } = require('../db/masterConnection');
const { isValidSlug, isOwnTenantDbName } = require('../utils/tenantNaming');

/**
 * Determine the tenant slug for a request.
 *
 * Production: ONLY the Host header, which must be exactly <slug>.<BASE_DOMAIN>.
 * Development/test: additionally `<slug>.localhost` and, when explicitly enabled,
 * the `X-Tenant-Slug` header. Body and query parameters are never consulted.
 */
function extractSlug(req) {
  const fromHost = extractSlugFromHost(req);
  if (config.allowDevTenantHeader) {
    const headerSlug = req.get(config.devTenantHeader);
    if (headerSlug !== undefined) {
      const slug = String(headerSlug).trim().toLowerCase();
      // The dev header may select a tenant only on a tenant-less host; it must never
      // silently override a different tenant named by the hostname.
      if (fromHost.slug && fromHost.slug !== slug) {
        throw new AppError(400, 'TENANT_CONFLICT', 'Tenant header does not match the request hostname');
      }
      return { slug, source: 'dev-header' };
    }
  }
  return fromHost;
}

function extractSlugFromHost(req) {
  const host = (req.hostname || '').toLowerCase();
  const suffixes = [`.${config.baseDomain}`];
  if (config.nodeEnv !== 'production') suffixes.push('.localhost');

  for (const suffix of suffixes) {
    if (host.endsWith(suffix)) {
      const sub = host.slice(0, -suffix.length);
      if (sub.includes('.')) return { slug: null, source: 'hostname' }; // nested subdomains not allowed
      return { slug: sub, source: 'hostname' };
    }
  }
  return { slug: null, source: null };
}

/** Projection of tenant fields that are safe to expose to clients. */
function toSafeTenant(doc) {
  return {
    id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    status: doc.status,
    branding: doc.branding || {},
    companyDetails: doc.companyDetails || {},
    subscription: doc.subscription
      ? { plan: doc.subscription.plan, maxUsers: doc.subscription.maxUsers }
      : undefined,
  };
}

async function resolveTenantBySlug(slug) {
  if (!slug) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant could not be identified from the request');
  if (!isValidSlug(slug)) throw new AppError(400, 'TENANT_INVALID', 'Tenant identifier is malformed');

  const doc = await getTenantsCollection().findOne({ slug });
  if (!doc) throw new AppError(404, 'TENANT_NOT_FOUND', 'Tenant not found');
  if (doc.status !== 'active') throw new AppError(403, 'TENANT_INACTIVE', 'Tenant is not active');
  if (!isOwnTenantDbName(doc.slug, doc.dbName)) {
    // Misconfigured master record: fail closed, do not leak the value.
    throw new AppError(500, 'TENANT_MISCONFIGURED', 'Tenant configuration is invalid');
  }
  return { slug: doc.slug, dbName: doc.dbName, safe: toSafeTenant(doc) };
}

async function resolveTenant(req) {
  const { slug, source } = extractSlug(req);
  const tenant = await resolveTenantBySlug(slug);
  return { ...tenant, source };
}

module.exports = { extractSlug, resolveTenant, resolveTenantBySlug, toSafeTenant };
