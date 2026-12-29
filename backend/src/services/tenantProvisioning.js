'use strict';
const { randomUUID } = require('crypto');
const config = require('../config/env');
const AppError = require('../utils/AppError');
const { getTenantsCollection } = require('../db/masterConnection');
const { getTenantConnection } = require('../db/tenantConnectionManager');
const { getUserModel } = require('../models/user.model');
const { hashPassword } = require('../utils/password');
const { tenantDbNameFor } = require('../utils/tenantNaming');
const { getRoleModel, ensureDefaultRoles } = require('../models/role.model');
const { getUsageEventModel } = require('../models/usage.model');

/**
 * Company registration → dedicated tenant database.
 *
 * Lifecycle of a registry record: provisioning → active, or provisioning → failed.
 * No multi-document transactions are used (they are not available on every
 * deployment); instead each step is guarded by an "attempt id" claim:
 *
 *  1. Claim the slug: insert {status:"provisioning", provisioning.attemptId} into
 *     tenantos_master.tenants. The unique slug index makes concurrent claims safe.
 *     A record that is "failed" (or "provisioning" but stale) can be re-claimed atomically.
 *  2. Refuse to touch the tenant DB unless it is empty: an existing database is never reused,
 *     altered or dropped.
 *  3. Create the users collection + indexes, then the owner account (hashed password).
 *  4. Flip the record to "active" only if this attempt still holds the claim.
 *
 * On failure the attempt (while still holding its claim) drops only the collections it
 * created, in a database it saw empty, then marks the record "failed".
 * Tenants that are not "active" are rejected by the tenant resolver, so a half-built
 * workspace is never usable.
 */

const NAMESPACE_EXISTS = 48;

// Individual steps live on an object so tests can inject failures.
const steps = {
  async initTenantDatabase(conn) {
    const User = getUserModel(conn);
    await User.createCollection().catch((err) => { if (err.code !== NAMESPACE_EXISTS) throw err; });
    await User.createIndexes();
    // Every new workspace gets its built-in roles (owner, admin, member) as system roles.
    const Role = getRoleModel(conn);
    await Role.createCollection().catch((err) => { if (err.code !== NAMESPACE_EXISTS) throw err; });
    await Role.createIndexes();
    await ensureDefaultRoles(Role);
    // Usage metering: create the events collection and its unique eventId index up front.
    const UsageEvent = getUsageEventModel(conn);
    await UsageEvent.createCollection().catch((err) => { if (err.code !== NAMESPACE_EXISTS) throw err; });
    await UsageEvent.createIndexes();
  },

  async createOwner(conn, { name, email, password }) {
    const User = getUserModel(conn);
    const passwordHash = await hashPassword(password);
    const [owner] = await User.create([{ name, email, role: 'owner', passwordHash }]);
    return owner;
  },
};

let registryIndexes = null;
/** Unique indexes on the registry. Only created when provisioning actually runs. */
function ensureRegistryIndexes() {
  if (!registryIndexes) {
    const tenants = getTenantsCollection();
    registryIndexes = Promise.all([
      tenants.createIndex({ slug: 1 }, { unique: true, name: 'slug_unique' }),
      tenants.createIndex({ dbName: 1 }, { unique: true, name: 'dbName_unique' }),
    ]).catch((err) => { registryIndexes = null; throw err; });
  }
  return registryIndexes;
}

async function claimSlug(tenants, { companyName, slug }, dbName, attemptId, now) {
  try {
    await tenants.insertOne({
      name: companyName,
      slug,
      dbName,
      status: 'provisioning',
      branding: {},
      provisioning: { attemptId, startedAt: now },
      createdAt: now,
      updatedAt: now,
    });
    return;
  } catch (err) {
    if (err.code !== 11000) throw err;
  }
  // Slug exists: only a failed or abandoned attempt may be taken over, atomically.
  const staleBefore = new Date(now.getTime() - config.provisioningStaleMs);
  const reclaimed = await tenants.findOneAndUpdate(
    {
      slug,
      dbName,
      $or: [{ status: 'failed' }, { status: 'provisioning', 'provisioning.startedAt': { $lt: staleBefore } }],
    },
    {
      $set: { name: companyName, status: 'provisioning', 'provisioning.attemptId': attemptId, 'provisioning.startedAt': now, updatedAt: now },
      $unset: { 'provisioning.failedAt': '', 'provisioning.failureCode': '' },
    }
  );
  if (!reclaimed) throw new AppError(409, 'SLUG_TAKEN', 'This workspace address is already taken');
}

const holdsClaim = (tenants, slug, attemptId) =>
  tenants.findOne({ slug, status: 'provisioning', 'provisioning.attemptId': attemptId }, { projection: { _id: 1 } });

async function failAttempt(tenants, conn, slug, attemptId, dbWasEmpty, err) {
  const failureCode = err instanceof AppError ? err.code : 'PROVISIONING_ERROR';
  try {
    if (!(await holdsClaim(tenants, slug, attemptId))) return; // someone else owns it now: touch nothing
    if (dbWasEmpty && conn) {
      // This attempt saw the database empty and is the only writer that can reach it
      // (non-active tenants are rejected by the resolver), so every collection in it is ours.
      const cols = await conn.db.listCollections({}, { nameOnly: true }).toArray();
      for (const { name } of cols) await conn.db.dropCollection(name);
    }
    await tenants.updateOne(
      { slug, status: 'provisioning', 'provisioning.attemptId': attemptId },
      { $set: { status: 'failed', updatedAt: new Date(), 'provisioning.failedAt': new Date(), 'provisioning.failureCode': failureCode } }
    );
  } catch (cleanupErr) {
    // Record stays "provisioning" and becomes reclaimable once stale.
    if (config.nodeEnv !== 'test') console.error(`[provisioning] cleanup for "${slug}" failed: ${cleanupErr.message}`);
  }
  if (config.nodeEnv !== 'test') console.error(`[provisioning] "${slug}" failed: ${failureCode}`);
}

/**
 * @param {object} input  already-validated registration ({ companyName, slug, adminName, adminEmail, password })
 * @returns {{ tenant: object, owner: object }}
 */
async function provisionTenant(input) {
  if (!config.allowTenantProvisioning) {
    throw new AppError(503, 'PROVISIONING_DISABLED', 'Company registration is currently disabled');
  }
  const dbName = tenantDbNameFor(input.slug); // server-side only
  const tenants = getTenantsCollection();
  await ensureRegistryIndexes();

  const attemptId = randomUUID();
  await claimSlug(tenants, input, dbName, attemptId, new Date());

  let conn = null;
  let dbWasEmpty = false;
  try {
    conn = getTenantConnection({ slug: input.slug, dbName });
    const existing = await conn.db.listCollections({}, { nameOnly: true }).toArray();
    if (existing.length) {
      throw new AppError(409, 'TENANT_DB_NOT_EMPTY', 'A database for this workspace already exists and needs administrator review');
    }
    dbWasEmpty = true;

    await steps.initTenantDatabase(conn);
    const owner = await steps.createOwner(conn, { name: input.adminName, email: input.adminEmail, password: input.password });

    const activated = await tenants.findOneAndUpdate(
      { slug: input.slug, status: 'provisioning', 'provisioning.attemptId': attemptId },
      { $set: { status: 'active', updatedAt: new Date(), 'provisioning.completedAt': new Date() }, $unset: { 'provisioning.attemptId': '' } },
      { returnDocument: 'after' }
    );
    if (!activated) throw new Error('Provisioning claim was lost before activation');

    return {
      tenant: { id: String(activated._id), name: activated.name, slug: activated.slug, status: activated.status },
      owner: owner.toJSON(),
    };
  } catch (err) {
    await failAttempt(tenants, conn, input.slug, attemptId, dbWasEmpty, err);
    if (err instanceof AppError) throw err;
    throw new AppError(500, 'PROVISIONING_FAILED', 'The workspace could not be created. Please try again.');
  }
}

module.exports = { provisionTenant, steps, _resetRegistryIndexCache: () => { registryIndexes = null; } };
