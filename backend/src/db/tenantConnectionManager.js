'use strict';
const config = require('../config/env');
const { getMasterConnection } = require('./masterConnection');
const { isValidTenantDbName, isValidSlug } = require('../utils/tenantNaming');

/**
 * Caches one Mongoose connection handle per tenant database.
 *
 * Handles come from baseConnection.useDb(dbName), which shares the single
 * underlying connection pool, so N tenants do not open N socket pools.
 *
 * Isolation guarantees:
 *  - The cache key is the dbName read from the master DB, never client input.
 *  - Each entry records the owning slug; a request for a dbName owned by a
 *    different slug throws instead of returning the other tenant's handle.
 *  - dbName must match tenant_<slug>, so system/master DBs can never be selected.
 */
const cache = new Map(); // dbName -> { slug, conn, lastUsed }
const stats = { created: 0, reused: 0 };

/**
 * Returns the cached database handle for a tenant, creating it on first use.
 * Synchronous: the real connection is opened once at startup by connectMaster();
 * useDb() only derives a handle that shares the master's socket pool.
 * Throws when slug/dbName break the naming rules, when dbName is the master
 * database, or when a cached dbName belongs to a different slug.
 */

function getTenantConnection(tenant) {
  if (!tenant || !isValidSlug(tenant.slug) || !isValidTenantDbName(tenant.dbName)) {
    throw new Error('Refusing to open tenant connection: invalid tenant slug or dbName');
  }
  if (tenant.dbName === config.masterDbName) {
    throw new Error('Refusing to use the master database as a tenant database');
  }

  const existing = cache.get(tenant.dbName);
  if (existing) {
    if (existing.slug !== tenant.slug) {
      throw new Error(`Tenant connection ownership mismatch for ${tenant.dbName}`);
    }
    existing.lastUsed = Date.now();
    stats.reused += 1;
    return existing.conn;
  }

  if (cache.size >= config.maxTenantConnections) evictLeastRecentlyUsed();

  const conn = getMasterConnection().useDb(tenant.dbName, { useCache: true });
  cache.set(tenant.dbName, { slug: tenant.slug, conn, lastUsed: Date.now() });
  stats.created += 1;
  return conn;
}

/** Drops the least recently used handle. Nothing to close: all handles share one pool. */

function evictLeastRecentlyUsed() {
  let oldestKey = null;
  let oldest = Infinity;
  for (const [k, v] of cache) if (v.lastUsed < oldest) { oldest = v.lastUsed; oldestKey = k; }
  if (oldestKey) cache.delete(oldestKey); // useDb handles share the base pool; nothing to close
}

/** Cache statistics: cached handles, handles created, and handles reused. */
function getStats() {
  return { cachedConnections: cache.size, ...stats };
}

/** Empties the cache and resets the statistics (used by tests). */
function clearTenantConnections() {
  cache.clear();
  stats.created = 0;
  stats.reused = 0;
}

/** Removes one tenant from the cache. Returns true if it was cached. */
function removeTenantConnection(dbName) {
  return cache.delete(dbName);
}


module.exports = {
  getTenantConnection,
  getStats,
  clearTenantConnections,
  removeTenantConnection,
};
