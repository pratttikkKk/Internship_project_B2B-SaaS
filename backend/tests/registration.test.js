'use strict';
// Provisioning ENABLED for this file only, against LOCAL throwaway databases.
process.env.ALLOW_TENANT_PROVISIONING = 'true';
process.env.RATE_LIMIT_REGISTER_MAX = '100';
process.env.RATE_LIMIT_LOGIN_MAX = '100';

const request = require('supertest');
const config = require('../src/config/env');
const { createApp } = require('../src/app');
const { getMasterConnection } = require('../src/db/masterConnection');
const provisioning = require('../src/services/tenantProvisioning');
const { verifyPassword } = require('../src/utils/password');
const { DEFAULT_ROLE_PERMISSIONS } = require('../src/models/role.model');
const { isLocalUri } = require('../src/utils/redactUri');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const SLUGS = ['reg-acme', 'reg-beta', 'reg-race', 'reg-initfail', 'reg-ownerfail', 'reg-occupied', 'reg-stale', 'reg-norm'];
const body = (slug, extra = {}) => ({
  companyName: `Company ${slug}`, slug, adminName: 'Jane Owner', adminEmail: `Owner@${slug}.test`, password: 'StrongPassword123!', ...extra,
});
const register = (b) => request(app).post('/api/companies/register').send(b);
const master = () => getMasterConnection();
const tenantDb = (slug) => master().useDb(`tenant_${slug}`).db;
const registry = (slug) => master().db.collection('tenants').findOne({ slug });

async function dropRegistrationDbs() {
  for (const s of SLUGS) await master().useDb(`tenant_${s}`).dropDatabase();
}

beforeAll(async () => {
  // Hard guard: this suite writes, so it must never run against a remote cluster.
  if (!isLocalUri(config.mongoUri)) throw new Error('registration tests must use local MongoDB');
  await setupTestDatabases();
  await dropRegistrationDbs();
});
afterAll(async () => {
  await dropRegistrationDbs();
  await teardownTestDatabases();
});
afterEach(() => jest.restoreAllMocks());

test('suite is connected to local MongoDB, not Atlas', () => {
  expect(isLocalUri(config.mongoUri)).toBe(true);
  expect(master().host).toMatch(/^(127\.0\.0\.1|localhost)$/);
});

describe('successful registration', () => {
  let res;
  beforeAll(async () => { res = await register(body('reg-acme')); });

  test('returns 201 with safe tenant and owner info', () => {
    expect(res.status).toBe(201);
    expect(res.body.data.tenant).toMatchObject({ name: 'Company reg-acme', slug: 'reg-acme', status: 'active' });
    expect(res.body.data.owner).toMatchObject({ name: 'Jane Owner', email: 'owner@reg-acme.test', role: 'owner' });
    expect(JSON.stringify(res.body)).not.toMatch(/dbName|passwordHash|StrongPassword|tenant_reg/);
  });

  test('registry record is active with a server-generated dbName', async () => {
    const rec = await registry('reg-acme');
    expect(rec).toMatchObject({ name: 'Company reg-acme', slug: 'reg-acme', dbName: 'tenant_reg-acme', status: 'active' });
    expect(rec.provisioning.attemptId).toBeUndefined();
    expect(rec.provisioning.completedAt).toBeInstanceOf(Date);
    expect(rec.createdAt).toBeInstanceOf(Date);
  });

  test('registry has unique indexes on slug and dbName', async () => {
    const idx = await master().db.collection('tenants').indexes();
    expect(idx.find((i) => i.name === 'slug_unique')).toMatchObject({ unique: true });
    expect(idx.find((i) => i.name === 'dbName_unique')).toMatchObject({ unique: true });
  });

  test('tenant DB has the users and roles collections, email index and one hashed owner', async () => {
    const db = tenantDb('reg-acme');
    const names = (await db.listCollections().toArray()).map((c) => c.name).sort();
    expect(names).toEqual(['roles', 'users']); // roles: built-in roles are seeded at registration
    expect((await db.collection('users').indexes()).map((i) => i.name)).toContain('email_1');
    const users = await db.collection('users').find().toArray();
    expect(users).toHaveLength(1);
    const roles = await db.collection('roles').find().toArray();
    expect(roles.map((r) => r.name).sort()).toEqual(['admin', 'member', 'owner']);
    expect(roles.every((r) => r.isSystem === true)).toBe(true);
    expect(users[0].role).toBe('owner');
    expect(users[0].passwordHash).toMatch(/^scrypt\$/);
    expect(JSON.stringify(users[0])).not.toContain('StrongPassword123!');
    expect(await verifyPassword('StrongPassword123!', users[0].passwordHash)).toBe(true);
    expect(await verifyPassword('wrong-password', users[0].passwordHash)).toBe(false);
  });

  test('the new company has the built-in roles, and only its owner can manage them', async () => {
    const api = (method, url, token) => request(app)[method](url).set('X-Tenant-Slug', 'reg-acme')
      .set('Authorization', `Bearer ${token}`);
    const signIn = async (email) => (await request(app).post('/api/auth/login').set('X-Tenant-Slug', 'reg-acme')
      .send({ email, password: 'StrongPassword123!' })).body.data.token;
    const owner = await signIn('owner@reg-acme.test');

    const { body: list } = await api('get', '/api/roles', owner);
    expect(list.data.map(({ name, permissions, isSystem }) => ({ name, permissions, isSystem }))).toEqual(
      ['admin', 'member', 'owner'].map((name) => ({ name, permissions: DEFAULT_ROLE_PERMISSIONS[name], isSystem: true }))
    );
    expect((await tenantDb('reg-acme').collection('roles').indexes()).find((i) => i.key.name)).toMatchObject({ unique: true });

    for (const role of ['admin', 'member']) {
      const created = await api('post', '/api/users', owner).send({ name: role, email: `${role}@roles.test`, password: 'StrongPassword123!', role });
      expect(created.status).toBe(201);
      const token = await signIn(`${role}@roles.test`);
      expect((await api('get', '/api/users', token)).status).toBe(200);
      expect((await api('get', '/api/roles', token)).status).toBe(role === 'admin' ? 200 : 403);
      expect((await api('post', '/api/roles', token).send({ name: 'extra', permissions: [] })).status).toBe(403);
      expect((await api('delete', `/api/users/${created.body.data.id}`, owner)).status).toBe(200);
    }
    expect((await api('patch', '/api/roles/member', owner).send({ permissions: [] })).body.error.code).toBe('SYSTEM_ROLE');
  });

  test('master DB holds no tenant users', async () => {
    const cols = (await master().db.listCollections().toArray()).map((c) => c.name);
    expect(cols).toEqual(['tenants']);
  });

  test('new tenant resolves through the existing middleware and hides the hash', async () => {
    const t = await request(app).get('/api/tenant').set('X-Tenant-Slug', 'reg-acme');
    expect(t.status).toBe(200);
    expect(t.body.data.slug).toBe('reg-acme');
    const login = await request(app).post('/api/auth/login').set('X-Tenant-Slug', 'reg-acme')
      .send({ email: 'owner@reg-acme.test', password: 'StrongPassword123!' });
    expect(login.status).toBe(200);
    const u = await request(app).get('/api/users').set('X-Tenant-Slug', 'reg-acme')
      .set('Authorization', `Bearer ${login.body.data.token}`);
    expect(u.status).toBe(200);
    expect(u.body.data).toHaveLength(1);
    expect(u.body.data[0]).toMatchObject({ role: 'owner' });
    expect(u.body.data[0].passwordHash).toBeUndefined();
  });
});

describe('tenant isolation', () => {
  test('each company gets its own database and sees only its own users', async () => {
    expect((await register(body('reg-beta'))).status).toBe(201);
    const loginA = await request(app).post('/api/auth/login').set('X-Tenant-Slug', 'reg-acme')
      .send({ email: 'owner@reg-acme.test', password: 'StrongPassword123!' });
    const loginB = await request(app).post('/api/auth/login').set('X-Tenant-Slug', 'reg-beta')
      .send({ email: 'owner@reg-beta.test', password: 'StrongPassword123!' });
    const a = await request(app).get('/api/users').set('X-Tenant-Slug', 'reg-acme')
      .set('Authorization', `Bearer ${loginA.body.data.token}`);
    const b = await request(app).get('/api/users').set('X-Tenant-Slug', 'reg-beta')
      .set('Authorization', `Bearer ${loginB.body.data.token}`);
    expect(a.body.data.map((u) => u.email)).toEqual(['owner@reg-acme.test']);
    expect(b.body.data.map((u) => u.email)).toEqual(['owner@reg-beta.test']);
    expect((await registry('reg-beta')).dbName).toBe('tenant_reg-beta');
  });

  test('existing tenants are unaffected', async () => {
    const r = await request(app).get('/api/tenant').set('X-Tenant-Slug', 'test-company-a');
    expect(r.status).toBe(200);
    expect(r.body.data.slug).toBe('test-company-a');
  });

  test('clients cannot set passwordHash directly through POST /api/users', async () => {
    const loginA = await request(app).post('/api/auth/login').set('X-Tenant-Slug', 'reg-acme')
      .send({ email: 'owner@reg-acme.test', password: 'StrongPassword123!' });
    const r = await request(app).post('/api/users').set('X-Tenant-Slug', 'reg-acme')
      .set('Authorization', `Bearer ${loginA.body.data.token}`)
      .send({ name: 'Mallory', email: 'm@reg-acme.test', role: 'owner', passwordHash: 'x' });
    expect(r.status).toBe(400);
    // role is now assignable (subject to anti-escalation checks); a raw passwordHash never is.
    expect(r.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['passwordHash']));
  });
});

describe('validation', () => {
  test('missing fields', async () => {
    const r = await register({});
    expect(r.status).toBe(400);
    expect(r.body.error.details.map((d) => d.field).sort()).toEqual(['adminEmail', 'adminName', 'companyName', 'password', 'slug']);
  });

  test('invalid email', async () => {
    const r = await register(body('reg-x', { adminEmail: 'not-an-email' }));
    expect(r.body.error.details.map((d) => d.field)).toEqual(['adminEmail']);
  });

  test.each([['ab'], ['-acme'], ['acme-'], ['a--b'], ['acme_co'], ['a'.repeat(41)], ['acme.co'], [42]])('invalid slug %p', async (slug) => {
    const r = await register(body('x', { slug }));
    expect(r.status).toBe(400);
    expect(r.body.error.details.map((d) => d.field)).toEqual(['slug']);
  });

  test.each([['admin'], ['www'], ['api'], ['Login']])('reserved slug %p', async (slug) => {
    const r = await register(body('x', { slug }));
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('SLUG_RESERVED');
  });

  test.each([['short1!A'], ['alllowercaseletters'], ['a'.repeat(129) + 'A1!']])('weak password %p', async (password) => {
    const r = await register(body('reg-x', { password }));
    expect(r.body.error.details.map((d) => d.field)).toEqual(['password']);
  });

  test('database name and connection string cannot be supplied', async () => {
    const r = await register(body('reg-x', { dbName: 'admin', mongoUri: 'mongodb://evil' }));
    expect(r.status).toBe(400);
    expect(r.body.error.details.map((d) => d.field).sort()).toEqual(['dbName', 'mongoUri']);
    expect(await registry('reg-x')).toBeNull();
  });

  test('slug is normalised (trim + lowercase)', async () => {
    const r = await register(body('x', { slug: '  Reg-Norm ' }));
    expect(r.status).toBe(201);
    expect(r.body.data.tenant.slug).toBe('reg-norm');
  });
});

describe('duplicates and concurrency', () => {
  test('duplicate slug is rejected', async () => {
    const r = await register(body('reg-acme'));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('SLUG_TAKEN');
    expect(await tenantDb('reg-acme').collection('users').countDocuments()).toBe(1);
  });

  test('existing active tenant cannot be re-registered', async () => {
    const r = await register(body('test-company-a'));
    expect(r.status).toBe(409);
    expect((await registry('test-company-a')).name).toBe('Test Company A');
  });

  test('concurrent registrations of one slug: exactly one wins', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => register(body('reg-race'))));
    const codes = results.map((r) => r.status).sort();
    expect(codes).toEqual([201, 409, 409, 409, 409, 409]);
    expect(await tenantDb('reg-race').collection('users').countDocuments()).toBe(1);
    expect((await registry('reg-race')).status).toBe('active');
  });
});

describe('failure handling', () => {
  test('database initialisation failure leaves no active tenant and no collections', async () => {
    jest.spyOn(provisioning.steps, 'initTenantDatabase').mockRejectedValueOnce(new Error('simulated init failure'));
    const r = await register(body('reg-initfail'));
    expect(r.status).toBe(500);
    expect(r.body.error.code).toBe('PROVISIONING_FAILED');
    expect(JSON.stringify(r.body)).not.toMatch(/simulated/);
    const rec = await registry('reg-initfail');
    expect(rec.status).toBe('failed');
    expect(rec.provisioning.failureCode).toBe('PROVISIONING_ERROR');
    expect(await tenantDb('reg-initfail').listCollections().toArray()).toEqual([]);
    const t = await request(app).get('/api/tenant').set('X-Tenant-Slug', 'reg-initfail');
    expect(t.body.error.code).toBe('TENANT_INACTIVE');
  });

  test('owner creation failure rolls back its own collections; a retry succeeds with one owner', async () => {
    jest.spyOn(provisioning.steps, 'createOwner').mockRejectedValueOnce(new Error('simulated owner failure'));
    const first = await register(body('reg-ownerfail'));
    expect(first.status).toBe(500);
    expect((await registry('reg-ownerfail')).status).toBe('failed');
    expect(await tenantDb('reg-ownerfail').listCollections().toArray()).toEqual([]);

    const retry = await register(body('reg-ownerfail'));
    expect(retry.status).toBe(201);
    expect((await registry('reg-ownerfail')).status).toBe('active');
    expect(await tenantDb('reg-ownerfail').collection('users').countDocuments()).toBe(1);
    expect(await tenantDb('reg-ownerfail').collection('roles').countDocuments()).toBe(3);
  });

  test('an existing non-empty database is never reused or dropped', async () => {
    await tenantDb('reg-occupied').collection('legacy').insertOne({ keep: true });
    const r = await register(body('reg-occupied'));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('TENANT_DB_NOT_EMPTY');
    expect(await tenantDb('reg-occupied').collection('legacy').countDocuments({ keep: true })).toBe(1);
    expect((await registry('reg-occupied')).status).toBe('failed');
  });

  test('an abandoned (stale) provisioning record can be reclaimed', async () => {
    await master().db.collection('tenants').insertOne({
      name: 'Old', slug: 'reg-stale', dbName: 'tenant_reg-stale', status: 'provisioning',
      provisioning: { attemptId: 'dead', startedAt: new Date(Date.now() - 2 * config.provisioningStaleMs) },
    });
    const r = await register(body('reg-stale'));
    expect(r.status).toBe(201);
    expect((await registry('reg-stale')).name).toBe('Company reg-stale');
  });

  test('a fresh provisioning record cannot be taken over', async () => {
    await master().db.collection('tenants').insertOne({
      name: 'Busy', slug: 'reg-busy', dbName: 'tenant_reg-busy', status: 'provisioning',
      provisioning: { attemptId: 'live', startedAt: new Date() },
    });
    expect((await register(body('reg-busy'))).status).toBe(409);
  });
});
