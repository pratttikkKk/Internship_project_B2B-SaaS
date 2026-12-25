'use strict';
/**
 * Grants `branding.manage` to the stored built-in owner role of each existing tenant.
 *
 *   npm run db:grant-branding                 # preview (default): reads only, writes nothing
 *   npm run db:grant-branding -- --apply      # add the permission (local MongoDB only)
 *   npm run db:grant-branding -- --revert     # undo exactly what --apply added (local only)
 *
 * Why: tenants seeded before branding.manage existed store an owner role document with a
 * fixed permission list, and stored roles take precedence over the built-in defaults.
 * Built-in roles cannot be edited through the API (403 SYSTEM_ROLE), and re-seeding never
 * updates existing roles, so those owners need this one-off migration.
 *
 * Safety:
 *  - Refuses to connect to anything but a local MongoDB, in every mode. Running against a
 *    remote cluster (e.g. Atlas) requires a reviewed code change and separate approval.
 *  - Only the stored role { name: 'owner', isSystem: true } is touched, and only by
 *    appending branding.manage when it is absent. No other permission or role changes.
 *  - Every role it modifies is recorded in that tenant's own `permission_migrations`
 *    collection. --revert removes the permission only from roles with an "applied"
 *    record, so owners that already had branding.manage (e.g. seeded after this change)
 *    are never touched.
 *  - Tenants whose dbName is not exactly tenant_<slug> are skipped.
 *  - After each write the role is re-read; if its permissions are not exactly the old list
 *    plus branding.manage, the run stops.
 */
const config = require('../src/config/env');
const { connectMaster, getMasterConnection, getTenantsCollection, disconnectMaster } = require('../src/db/masterConnection');
const { isValidSlug, isValidTenantDbName } = require('../src/utils/tenantNaming');
const { isLocalUri, redactMongoUri } = require('../src/utils/redactUri');

const MIGRATION_ID = 'grant-branding-manage-to-owner';
const PERMISSION = 'branding.manage';
const TRACKING_COLLECTION = 'permission_migrations';
const MODES = Object.freeze({ '--apply': 'apply', '--revert': 'revert' });

function parseMode(argv) {
  const flags = argv.filter((a) => a.startsWith('-'));
  const unknown = flags.filter((f) => !MODES[f]);
  if (unknown.length) throw new Error(`Unknown option(s): ${unknown.join(', ')}. Use --apply or --revert, or no option to preview.`);
  if (flags.length > 1) throw new Error('Use at most one of --apply or --revert.');
  return flags.length ? MODES[flags[0]] : 'preview';
}

/** Hard stop for any non-local cluster, whatever the mode. */
function assertLocalTarget(mongoUri) {
  if (!isLocalUri(mongoUri)) {
    throw new Error(
      `Refusing to run against a non-local MongoDB (${redactMongoUri(mongoUri)}). ` +
      'This migration may only touch the local development database.'
    );
  }
}

const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);

async function migrateTenant(tenant, { masterConn, masterDbName, mode, now }) {
  const { slug, dbName } = tenant;
  const base = { slug, dbName, status: tenant.status };
  if (!isValidSlug(slug) || !isValidTenantDbName(dbName) || dbName !== `tenant_${slug}` || dbName === masterDbName) {
    return { ...base, action: 'skipped: invalid tenant database name' };
  }

  const db = masterConn.useDb(dbName, { useCache: true }).db;
  const roles = db.collection('roles');
  const tracking = db.collection(TRACKING_COLLECTION);
  const owner = await roles.findOne({ name: 'owner', isSystem: true });
  const record = await tracking.findOne({ _id: MIGRATION_ID });
  const hasPermission = Boolean(owner && owner.permissions.includes(PERMISSION));

  if (record && record.state === 'pending') {
    return { ...base, action: 'needs review: an earlier run was interrupted (tracking record is pending); nothing changed' };
  }

  if (mode === 'revert') {
    if (!record || record.state !== 'applied') return { ...base, action: 'nothing to revert: not modified by this migration' };
    const result = await roles.updateOne(
      { _id: record.roleId, name: 'owner', isSystem: true, permissions: PERMISSION },
      { $pull: { permissions: PERMISSION }, $set: { updatedAt: now } }
    );
    await tracking.updateOne({ _id: MIGRATION_ID }, { $set: { state: 'reverted', revertedAt: now } });
    const after = await roles.findOne({ _id: record.roleId });
    const restored = Boolean(after) && sameList(after.permissions, record.before);
    return {
      ...base,
      action: result.modifiedCount ? 'reverted: branding.manage removed' : 'reverted: permission was already absent',
      before: record.before,
      after: after ? after.permissions : null,
      note: restored ? undefined : 'permissions differ from the pre-migration list (changed since apply?)',
    };
  }

  if (!owner) {
    // authenticate() uses any stored role named "owner", system or not; only report the
    // defaults when there really is no stored owner role.
    if (await roles.findOne({ name: 'owner' })) {
      return { ...base, action: 'needs review: stored owner role is not marked as a system role; nothing changed' };
    }
    return { ...base, action: 'skipped: no stored owner role (owners use the built-in defaults, which include it)' };
  }
  if (hasPermission) {
    return {
      ...base,
      action: record && record.state === 'applied'
        ? 'already applied by this migration (revert would remove it)'
        : 'already has branding.manage (not added by this migration; revert will not touch it)',
    };
  }
  if (mode === 'preview') return { ...base, action: 'would add branding.manage', before: owner.permissions, after: [...owner.permissions, PERMISSION] };

  // apply: record intent first, then append exactly one permission, then verify.
  await tracking.updateOne(
    { _id: MIGRATION_ID },
    {
      $set: { state: 'pending', roleId: owner._id, permission: PERMISSION, before: owner.permissions, startedAt: now },
      $unset: { appliedAt: '', revertedAt: '' },
    },
    { upsert: true }
  );
  const result = await roles.updateOne(
    { _id: owner._id, name: 'owner', isSystem: true, permissions: { $ne: PERMISSION } },
    { $push: { permissions: PERMISSION }, $set: { updatedAt: now } }
  );
  if (!result.modifiedCount) {
    // Someone added it between the read and the write: we did not change this role.
    await tracking.deleteOne({ _id: MIGRATION_ID, state: 'pending' });
    return { ...base, action: 'already has branding.manage (added concurrently; not tracked)' };
  }
  await tracking.updateOne({ _id: MIGRATION_ID }, { $set: { state: 'applied', appliedAt: now } });

  const after = await roles.findOne({ _id: owner._id });
  const expected = [...owner.permissions, PERMISSION];
  if (!after || !sameList(after.permissions, expected)) {
    throw new Error(`Verification failed for ${slug}: owner permissions are not exactly the previous list plus ${PERMISSION}. Stopping.`);
  }
  return { ...base, action: 'added branding.manage', before: owner.permissions, after: after.permissions };
}

/**
 * Runs the migration over every tenant in the master registry.
 * @param {{ masterConn, tenantsCollection, masterDbName: string, mode: 'preview'|'apply'|'revert', now?: Date }} opts
 */
async function runMigration({ masterConn, tenantsCollection, masterDbName, mode, now = new Date() }) {
  if (!['preview', 'apply', 'revert'].includes(mode)) throw new Error(`Unknown mode: ${mode}`);
  const tenants = await tenantsCollection
    .find({}, { projection: { slug: 1, dbName: 1, status: 1 } })
    .sort({ slug: 1 })
    .toArray();
  const report = [];
  for (const tenant of tenants) {
    report.push(await migrateTenant(tenant, { masterConn, masterDbName, mode, now }));
  }
  return report;
}

function printReport(mode, report) {
  if (!report.length) console.log('No tenants registered in the master database.');
  for (const r of report) {
    console.log(`- ${r.slug} (${r.status}) → ${r.dbName}: ${r.action}`);
    if (r.before) console.log(`    before: ${r.before.join(', ')}`);
    if (r.after) console.log(`    after:  ${r.after.join(', ')}`);
    if (r.note) console.log(`    note:   ${r.note}`);
  }
  if (mode === 'preview') console.log('\nPreview only: nothing was written. Re-run with --apply to make these changes.');
}

async function main(argv = process.argv.slice(2)) {
  const mode = parseMode(argv);
  assertLocalTarget(config.mongoUri);
  console.log(`Migration: ${MIGRATION_ID}`);
  console.log(`Mode: ${mode} | target: ${redactMongoUri(config.mongoUri)} | master DB: ${config.masterDbName}\n`);
  await connectMaster();
  try {
    const report = await runMigration({
      masterConn: getMasterConnection(),
      tenantsCollection: getTenantsCollection(),
      masterDbName: config.masterDbName,
      mode,
    });
    printReport(mode, report);
  } finally {
    await disconnectMaster().catch(() => {});
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`✖ ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = { runMigration, parseMode, assertLocalTarget, MIGRATION_ID, PERMISSION, TRACKING_COLLECTION };
