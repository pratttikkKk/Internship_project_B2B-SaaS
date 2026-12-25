'use strict';
/**
 * scripts/grant-branding-permission.js, exercised only against the throwaway test master
 * and tenant_test-* databases on local MongoDB. Real tenant databases are never opened.
 */
const path = require('path');
const { spawnSync } = require('child_process');
const request = require('supertest');
const config = require('../src/config/env');
const { createApp } = require('../src/app');
const { getMasterConnection } = require('../src/db/masterConnection');
const { getUserModel } = require('../src/models/user.model');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { hashPassword } = require('../src/utils/password');
const { signToken } = require('../src/utils/jwt');
const {
  runMigration, parseMode, assertLocalTarget, MIGRATION_ID, PERMISSION, TRACKING_COLLECTION,
} = require('../scripts/grant-branding-permission');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const SIX = ['users.read', 'users.create', 'users.update', 'users.delete', 'roles.read', 'roles.manage'];
const A = 'test-company-a';      // stored owner without branding.manage -> migrated
const B = 'test-company-b';      // stored owner that already has it (untracked) -> never touched
const S = 'test-suspended';      // stored owner without it -> migrated (status does not matter)
const TENANT_DBS = [A, B, S].map((s) => `tenant_${s}`);

const db = (dbName) => getMasterConnection().useDb(dbName, { useCache: true }).db;
const plain = (v) => JSON.parse(JSON.stringify(v));
const snapshot = async () => {
  const out = {};
  for (const name of TENANT_DBS) {
    out[name] = {
      roles: plain(await db(name).collection('roles').find({}).sort({ name: 1 }).toArray()),
      tracking: plain(await db(name).collection(TRACKING_COLLECTION).find({}).toArray()),
    };
  }
  return out;
};
const run = (mode) => runMigration({
  masterConn: getMasterConnection(),
  tenantsCollection: getMasterConnection().db.collection('tenants'),
  masterDbName: config.masterDbName,
  mode,
});
const actionFor = (report, slug) => report.find((r) => r.slug === slug).action;
const ownerPerms = async (slug) => (await db(`tenant_${slug}`).collection('roles').findOne({ name: 'owner' })).permissions;

const app = createApp();
let ownerToken;
let original;

beforeAll(async () => {
  await setupTestDatabases(); // asserts local MongoDB + tenantos_test_master before any write
  const now = new Date();
  const role = (name, permissions, isSystem = true) => ({ name, permissions, isSystem, createdAt: now, updatedAt: now });
  await db(`tenant_${A}`).collection('roles').insertMany([
    role('owner', [...SIX]),
    role('admin', ['users.read', 'users.create', 'users.update', 'users.delete', 'roles.read']),
    role('member', ['users.read']),
    role('auditor', ['users.read', 'roles.read'], false),
  ]);
  await db(`tenant_${B}`).collection('roles').insertMany([role('owner', [...SIX, PERMISSION]), role('member', ['users.read'])]);
  await db(`tenant_${S}`).collection('roles').insertOne(role('owner', [...SIX]));

  const tenantId = (await request(app).get('/api/tenant').set('X-Tenant-Slug', A)).body.data.id;
  const owner = await getUserModel(getTenantConnection({ slug: A, dbName: `tenant_${A}` })).create({
    name: 'Owner', email: 'owner@a.test', role: 'owner', status: 'active', passwordHash: await hashPassword('StrongPassword123!'),
  });
  ownerToken = signToken({ sub: String(owner._id), tenantId, tenantSlug: A, role: 'owner' });
  original = await snapshot();
});
afterAll(teardownTestDatabases);

const patchBranding = () => request(app).patch('/api/tenant/branding').set('X-Tenant-Slug', A)
  .set('Authorization', `Bearer ${ownerToken}`).send({ primaryColor: '#123456' });

describe('target and option guards', () => {
  test.each([
    ['mongodb+srv://user:secretpw@cluster0.example.mongodb.net/?retryWrites=true'],
    ['mongodb://user:secretpw@10.0.0.5:27017'],
    ['mongodb://127.0.0.1:27017,db.example.com:27017'],
  ])('refuses non-local MongoDB %s without leaking credentials', (uri) => {
    expect(() => assertLocalTarget(uri)).toThrow(/Refusing to run against a non-local MongoDB/);
    try { assertLocalTarget(uri); } catch (e) { expect(e.message).not.toContain('secretpw'); }
  });

  test('accepts the local development database', () => {
    expect(() => assertLocalTarget('mongodb://127.0.0.1:27017')).not.toThrow();
    expect(() => assertLocalTarget('mongodb://localhost:27017/tenantos_master')).not.toThrow();
  });

  test('preview is the default; --apply and --revert are explicit and exclusive', () => {
    expect(parseMode([])).toBe('preview');
    expect(parseMode(['--apply'])).toBe('apply');
    expect(parseMode(['--revert'])).toBe('revert');
    expect(() => parseMode(['--apply', '--revert'])).toThrow();
    expect(() => parseMode(['--force'])).toThrow(/Unknown option/);
  });

  test('the CLI refuses a remote URI before connecting, in every mode', () => {
    const script = path.join(__dirname, '..', 'scripts', 'grant-branding-permission.js');
    for (const args of [[], ['--apply'], ['--revert']]) {
      const out = spawnSync(process.execPath, [script, ...args], {
        env: { ...process.env, NODE_ENV: 'development', MONGO_URI: 'mongodb+srv://user:secretpw@cluster0.invalid' },
        encoding: 'utf8',
        timeout: 15000,
      });
      expect(out.status).toBe(1);
      expect(out.stderr).toMatch(/Refusing to run against a non-local MongoDB/);
      expect(out.stderr + out.stdout).not.toContain('secretpw');
    }
  });
});

describe('migration lifecycle', () => {
  test('before migrating, an owner with a stored legacy role cannot change branding', async () => {
    expect((await patchBranding()).status).toBe(403);
  });

  test('preview reports the plan and writes nothing', async () => {
    const report = await run('preview');
    expect(actionFor(report, A)).toBe('would add branding.manage');
    expect(actionFor(report, S)).toBe('would add branding.manage');
    expect(actionFor(report, B)).toMatch(/^already has branding.manage \(not added by this migration/);
    expect(actionFor(report, 'test-bad-db')).toMatch(/^skipped: invalid tenant database name/);
    expect(await snapshot()).toEqual(original);
  });

  test('apply appends branding.manage to stored owner roles only, and tracks what it changed', async () => {
    const report = await run('apply');
    expect(actionFor(report, A)).toBe('added branding.manage');
    expect(actionFor(report, S)).toBe('added branding.manage');
    expect(actionFor(report, B)).toMatch(/^already has branding.manage/);

    expect(await ownerPerms(A)).toEqual([...SIX, PERMISSION]);
    expect(await ownerPerms(S)).toEqual([...SIX, PERMISSION]);

    const now = await snapshot();
    const others = (snap, name) => snap[name].roles.filter((r) => r.name !== 'owner');
    for (const name of TENANT_DBS) expect(others(now, name)).toEqual(others(original, name));
    expect(now[`tenant_${B}`]).toEqual(original[`tenant_${B}`]); // untracked owner untouched, no record

    const record = await db(`tenant_${A}`).collection(TRACKING_COLLECTION).findOne({ _id: MIGRATION_ID });
    expect(record).toMatchObject({ state: 'applied', permission: PERMISSION, before: SIX });
  });

  test('after migrating, that owner can change branding', async () => {
    expect((await patchBranding()).status).toBe(200);
  });

  test('applying twice changes nothing', async () => {
    const before = await snapshot();
    const report = await run('apply');
    expect(actionFor(report, A)).toMatch(/^already applied by this migration/);
    expect(await snapshot()).toEqual(before);
  });

  test('revert removes only what the migration added and restores the exact previous lists', async () => {
    const report = await run('revert');
    expect(actionFor(report, A)).toBe('reverted: branding.manage removed');
    expect(actionFor(report, S)).toBe('reverted: branding.manage removed');
    expect(actionFor(report, B)).toBe('nothing to revert: not modified by this migration');

    expect(await ownerPerms(A)).toEqual(SIX);
    expect(await ownerPerms(S)).toEqual(SIX);
    expect(await ownerPerms(B)).toEqual([...SIX, PERMISSION]); // never added by us, never removed

    const now = await snapshot();
    const rolesWithoutTimestamps = (snap) => Object.fromEntries(Object.entries(snap).map(([k, v]) => [
      k, v.roles.map(({ updatedAt, ...rest }) => rest),
    ]));
    expect(rolesWithoutTimestamps(now)).toEqual(rolesWithoutTimestamps(original));
    expect((await db(`tenant_${A}`).collection(TRACKING_COLLECTION).findOne({ _id: MIGRATION_ID })).state).toBe('reverted');
    expect((await patchBranding()).status).toBe(403);
  });

  test('reverting twice changes nothing', async () => {
    const before = await snapshot();
    const report = await run('revert');
    expect(actionFor(report, A)).toBe('nothing to revert: not modified by this migration');
    expect(await snapshot()).toEqual(before);
  });

  test('an interrupted run (pending record) is reported for review and left untouched', async () => {
    const tracking = db(`tenant_${A}`).collection(TRACKING_COLLECTION);
    await tracking.updateOne({ _id: MIGRATION_ID }, { $set: { state: 'pending' } });
    const before = (await snapshot())[`tenant_${A}`];
    for (const mode of ['apply', 'revert']) {
      const report = await run(mode);
      expect(actionFor(report, A)).toMatch(/^needs review/);
    }
    // Only A is pending; other tenants are migrated and reverted normally by this loop.
    expect((await snapshot())[`tenant_${A}`]).toEqual(before);
  });

  test('a stored owner role that is not a system role is flagged, not reported as using defaults', async () => {
    const roles = db(`tenant_${S}`).collection('roles');
    await roles.updateOne({ name: 'owner' }, { $set: { isSystem: false } });
    try {
      const before = (await snapshot())[`tenant_${S}`];
      for (const mode of ['preview', 'apply']) {
        expect(actionFor(await run(mode), S)).toMatch(/^needs review: stored owner role is not marked as a system role/);
      }
      expect((await snapshot())[`tenant_${S}`]).toEqual(before);
    } finally {
      await roles.updateOne({ name: 'owner' }, { $set: { isSystem: true } });
    }
  });

  test('a tenant with no stored owner role is skipped and left untouched', async () => {
    const roles = db(`tenant_${S}`).collection('roles');
    const saved = await roles.findOne({ name: 'owner' });
    await roles.deleteOne({ _id: saved._id });
    try {
      expect(actionFor(await run('apply'), S)).toMatch(/^skipped: no stored owner role/);
      expect(await roles.countDocuments()).toBe(0);
    } finally {
      await roles.insertOne(saved);
    }
  });
});
