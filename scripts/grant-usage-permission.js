'use strict';
/**
 * Grants `usage.read` to the stored built-in owner and admin roles of existing tenants.
 *
 *   npm run db:grant-usage                 # preview: reads only, writes nothing
 *   npm run db:grant-usage -- --apply      # add the permission
 *   npm run db:grant-usage -- --revert     # remove exactly what --apply added
 *
 * Why: stored roles take precedence over the built-in defaults, so tenants created before usage.read
 * existed would never receive it. Only { name: owner|admin, isSystem: true } roles are touched, and only
 * by appending usage.read when it is absent. Every change is recorded in the tenant's own
 * permission_migrations collection, so --revert removes only what this script added.
 *
 * Safety: local MongoDB only, unless ALLOW_REMOTE_MIGRATION=true is set on purpose (a personal dev cluster).
 */
const config = require('../src/config/env');
const {
  connectMaster, getMasterConnection, getTenantsCollection, disconnectMaster,
} = require('../src/db/masterConnection');
const { isValidSlug, isValidTenantDbName } = require('../src/utils/tenantNaming');
const { isLocalUri, redactMongoUri } = require('../src/utils/redactUri');

const MIGRATION_ID = 'grant-usage-read';
const PERMISSION = 'usage.read';
const ROLE_NAMES = ['owner', 'admin'];
const TRACKING = 'permission_migrations';

function parseMode(argv) {
  const known = { '--apply': 'apply', '--revert': 'revert' };
  const flags = argv.filter((a) => a.startsWith('-'));
  const unknown = flags.filter((f) => !known[f]);
  if (unknown.length) throw new Error(`Unknown option(s): ${unknown.join(', ')}. Use --apply, --revert, or nothing to preview.`);
  if (flags.length > 1) throw new Error('Use at most one of --apply or --revert.');
  return flags.length ? known[flags[0]] : 'preview';
}

function assertTarget() {
  if (isLocalUri(config.mongoUri)) return;
  if (process.env.ALLOW_REMOTE_MIGRATION === 'true') {
    console.log(`WARNING: remote cluster (${redactMongoUri(config.mongoUri)}) allowed by ALLOW_REMOTE_MIGRATION=true`);
    return;
  }
  throw new Error(
    `Refusing to run against a non-local MongoDB (${redactMongoUri(config.mongoUri)}). ` +
    'For a personal dev cluster set ALLOW_REMOTE_MIGRATION=true.'
  );
}

async function migrateTenant(tenant, { masterConn, masterDbName, mode, now }) {
  const { slug, dbName } = tenant;
  const base = { slug, dbName };
  if (!isValidSlug(slug) || !isValidTenantDbName(dbName) || dbName !== `tenant_${slug}` || dbName === masterDbName) {
    return { ...base, action: 'skipped: invalid tenant database name' };
  }
  const db = masterConn.useDb(dbName, { useCache: true }).db;
  const roles = db.collection('roles');
  const tracking = db.collection(TRACKING);
  const changed = [];

  if (mode === 'revert') {
    const record = await tracking.findOne({ _id: MIGRATION_ID });
    if (!record || !Array.isArray(record.roles) || !record.roles.length) {
      return { ...base, action: 'nothing to revert: not modified by this migration' };
    }
    for (const name of record.roles) {
      const r = await roles.updateOne(
        { name, isSystem: true, permissions: PERMISSION },
        { $pull: { permissions: PERMISSION }, $set: { updatedAt: now } }
      );
      if (r.modifiedCount) changed.push(name);
    }
    await tracking.updateOne({ _id: MIGRATION_ID }, { $set: { roles: [], state: 'reverted', revertedAt: now } });
    return { ...base, action: changed.length ? `reverted: removed from ${changed.join(', ')}` : 'reverted: already absent' };
  }

  for (const name of ROLE_NAMES) {
    const doc = await roles.findOne({ name, isSystem: true });
    if (!doc || (doc.permissions || []).includes(PERMISSION)) continue;
    changed.push(name);
    if (mode === 'apply') {
      const r = await roles.updateOne(
        { _id: doc._id, permissions: { $ne: PERMISSION } },
        { $push: { permissions: PERMISSION }, $set: { updatedAt: now } }
      );
      if (r.modifiedCount) {
        await tracking.updateOne(
          { _id: MIGRATION_ID },
          { $addToSet: { roles: name }, $set: { state: 'applied', appliedAt: now } },
          { upsert: true }
        );
      }
    }
  }
  if (!changed.length) return { ...base, action: 'nothing to do: no stored owner/admin role needs it' };
  return { ...base, action: mode === 'apply' ? `added to: ${changed.join(', ')}` : `would add to: ${changed.join(', ')}` };
}

(async () => {
  try {
    const mode = parseMode(process.argv.slice(2));
    assertTarget();
    console.log(`Mode: ${mode} | ${redactMongoUri(config.mongoUri)}`);
    await connectMaster();
    const masterConn = getMasterConnection();
    const tenants = await getTenantsCollection().find({}, { projection: { slug: 1, dbName: 1 } }).toArray();
    if (!tenants.length) console.log('No tenants registered in the master database.');
    const now = new Date();
    for (const t of tenants) {
      const r = await migrateTenant(t, { masterConn, masterDbName: config.masterDbName, mode, now });
      console.log(`  - ${r.slug}: ${r.action}`);
    }
  } catch (err) {
    console.error(`✖ ${err.message}`);
    process.exitCode = 1;
  } finally {
    await disconnectMaster().catch(() => {});
  }
})();