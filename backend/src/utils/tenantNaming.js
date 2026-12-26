'use strict';

// Slugs: lowercase alphanumerics and single hyphens, 2-63 chars (valid DNS label).
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/;
// Tenant DB names must follow the tenant_<slug> convention. Anything else
// (admin, local, config, tenantos_master, ...) is refused.
const DB_NAME_RE = /^tenant_[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/;

const isValidSlug = (s) => typeof s === 'string' && SLUG_RE.test(s);
const isValidTenantDbName = (n) => typeof n === 'string' && DB_NAME_RE.test(n);

// Workspace addresses that can never be registered (platform hosts and route-like words).
const RESERVED_SLUGS = new Set([
  'www', 'api', 'app', 'admin', 'administrator', 'root', 'system', 'master', 'tenantos', 'tenant', 'tenants',
  'localhost', 'mail', 'email', 'smtp', 'ftp', 'static', 'assets', 'cdn', 'media', 'files', 'support', 'help',
  'status', 'docs', 'blog', 'dev', 'test', 'staging', 'prod', 'production', 'demo', 'auth', 'login', 'logout',
  'register', 'signup', 'signin', 'account', 'accounts', 'billing', 'dashboard', 'settings', 'security',
]);

/** The only way a tenant database name is produced: always server-side, from a validated slug. */
function tenantDbNameFor(slug) {
  const dbName = `tenant_${slug}`;
  if (!isValidSlug(slug) || !isValidTenantDbName(dbName)) throw new Error('Cannot derive a tenant database name');
  return dbName;
}

/** True only for the tenant's own database, so a registry record can never name another tenant's. */
const isOwnTenantDbName = (slug, dbName) => isValidSlug(slug) && isValidTenantDbName(dbName) && dbName === `tenant_${slug}`;

module.exports = { isValidSlug, isValidTenantDbName, isOwnTenantDbName, tenantDbNameFor, RESERVED_SLUGS };
