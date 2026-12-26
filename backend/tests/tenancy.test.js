'use strict';
const request = require('supertest');
const { createApp } = require('../src/app');
const { getStats, clearTenantConnections, getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUserModel } = require('../src/models/user.model');
const { signToken } = require('../src/utils/jwt');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const asTenant = (slug) => ({ 'X-Tenant-Slug': slug });
// POST /api/users requires an administrator-supplied initial password.
const PW = 'StrongPassword123!';

async function createTenantOwnerToken(slug, tenantId) {
  const conn = getTenantConnection({ slug, dbName: `tenant_${slug}` });
  const User = getUserModel(conn);
  const owner = await User.create({
    name: `Owner ${slug}`,
    email: `owner@${slug}.test`,
    role: 'owner',
    status: 'active',
  });
  return signToken({
    sub: String(owner._id),
    tenantId,
    tenantSlug: slug,
    role: 'owner',
  });
}

beforeAll(setupTestDatabases);
afterAll(teardownTestDatabases);

describe('health', () => {
  test('GET /api/health needs no tenant', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ status: 'ok', database: 'connected' });
  });
});

describe('tenant resolution', () => {
  test('Company A resolves to its own database', async () => {
    const res = await request(app).get('/api/tenant').set(asTenant('test-company-a'));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ slug: 'test-company-a', name: 'Test Company A', branding: { primaryColor: '#2563EB' } });
    const conn = getTenantConnection({ slug: 'test-company-a', dbName: 'tenant_test-company-a' });
    expect(conn.name).toBe('tenant_test-company-a');
  });

  test('Company B resolves to its own database', async () => {
    const res = await request(app).get('/api/tenant').set(asTenant('test-company-b'));
    expect(res.status).toBe(200);
    expect(res.body.data.slug).toBe('test-company-b');
    const conn = getTenantConnection({ slug: 'test-company-b', dbName: 'tenant_test-company-b' });
    expect(conn.name).toBe('tenant_test-company-b');
  });

  test('subdomain hostname resolves the tenant', async () => {
    const res = await request(app).get('/api/tenant').set('Host', 'test-company-b.tenantos.test');
    expect(res.status).toBe(200);
    expect(res.body.data.slug).toBe('test-company-b');
  });

  test('tenant response never exposes dbName', async () => {
    const res = await request(app).get('/api/tenant').set(asTenant('test-company-a'));
    expect(JSON.stringify(res.body)).not.toMatch(/dbName|tenant_test/);
  });

  test('unknown tenant is rejected with 404', async () => {
    const res = await request(app).get('/api/users').set(asTenant('no-such-co'));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found' } });
  });

  test('inactive tenant is rejected with 403', async () => {
    const res = await request(app).get('/api/users').set(asTenant('test-suspended'));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TENANT_INACTIVE');
  });

  test('missing tenant information is rejected with 400', async () => {
    const res = await request(app).get('/api/users').set('Host', 'localhost');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TENANT_REQUIRED');
  });

  test.each([['../admin'], ['Company A'], ['a'], ['{"$ne":null}'], ['-bad-']])('malformed slug %s is rejected', async (slug) => {
    const res = await request(app).get('/api/users').set(asTenant(slug));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TENANT_INVALID');
  });

  test('nested subdomains are rejected', async () => {
    const res = await request(app).get('/api/tenant').set('Host', 'x.test-company-a.tenantos.test');
    expect(res.status).toBe(400);
  });

  test('master record pointing at a non-tenant DB fails closed', async () => {
    const res = await request(app).get('/api/users').set(asTenant('test-bad-db'));
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('TENANT_MISCONFIGURED');
    expect(JSON.stringify(res.body)).not.toMatch(/admin/);
  });

  test("a modified master record cannot give a tenant another tenant's database", async () => {
    const tenants = require('../src/db/masterConnection').getMasterConnection().db.collection('tenants');
    const setDb = (dbName) => tenants.updateOne({ slug: 'test-company-b' }, { $set: { dbName } });
    clearTenantConnections(); // nothing is cached, so only the mapping rule can refuse
    await setDb('tenant_test-company-a');
    try {
      const login = await request(app).post('/api/auth/login').set(asTenant('test-company-b')).send({ email: 'x@a.test', password: PW });
      expect([login.status, login.body.error.code]).toEqual([500, 'TENANT_MISCONFIGURED']);
      expect(JSON.stringify(login.body)).not.toContain('tenant_test');
      expect((await request(app).get('/api/tenant').set(asTenant('test-company-a'))).status).toBe(200);
    } finally {
      await setDb('tenant_test-company-b');
      clearTenantConnections();
    }
    expect((await request(app).get('/api/tenant').set(asTenant('test-company-b'))).status).toBe(200);
  });

  test('query/body tenant fields are ignored for routing', async () => {
    const res = await request(app).get('/api/tenant?slug=test-company-b&dbName=tenant_test-company-b').set(asTenant('test-company-a'));
    expect(res.body.data.slug).toBe('test-company-a');
    const noTenant = await request(app).get('/api/users?tenant=test-company-a&slug=test-company-a').set('Host', 'localhost');
    expect(noTenant.status).toBe(400);
  });
});

describe('tenant data isolation', () => {
  let tokenA;
  let tokenB;
  let userA;
  let userB;

  beforeAll(async () => {
    const tA = (await request(app).get('/api/tenant').set(asTenant('test-company-a'))).body.data;
    const tB = (await request(app).get('/api/tenant').set(asTenant('test-company-b'))).body.data;
    tokenA = await createTenantOwnerToken('test-company-a', tA.id);
    tokenB = await createTenantOwnerToken('test-company-b', tB.id);

    userA = (await request(app).post('/api/users').set(asTenant('test-company-a')).set('Authorization', `Bearer ${tokenA}`).send({ name: 'Alice A', email: 'alice@a.test', password: PW })).body.data;
    userB = (await request(app).post('/api/users').set(asTenant('test-company-b')).set('Authorization', `Bearer ${tokenB}`).send({ name: 'Bob B', email: 'bob@b.test', password: PW })).body.data;
  });

  test('users are created in their own tenant', () => {
    expect(userA).toMatchObject({ name: 'Alice A', email: 'alice@a.test', status: 'active' });
    expect(userB).toMatchObject({ name: 'Bob B', email: 'bob@b.test' });
  });

  test('Company A lists only its own users', async () => {
    const res = await request(app).get('/api/users').set(asTenant('test-company-a')).set('Authorization', `Bearer ${tokenA}`);
    expect(res.body.data.map((u) => u.email)).toContain('alice@a.test');
    expect(res.body.data.map((u) => u.email)).not.toContain('bob@b.test');
    expect(res.body.meta.total).toBe(2);
  });

  test('Company B lists only its own users', async () => {
    const res = await request(app).get('/api/users').set(asTenant('test-company-b')).set('Authorization', `Bearer ${tokenB}`);
    expect(res.body.data.map((u) => u.email)).toContain('bob@b.test');
    expect(res.body.data.map((u) => u.email)).not.toContain('alice@a.test');
  });

  test("Company A cannot retrieve Company B's user by id", async () => {
    const res = await request(app).get(`/api/users/${userB.id}`).set(asTenant('test-company-a')).set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('USER_NOT_FOUND');
  });

  test("Company B cannot retrieve Company A's user by id", async () => {
    const res = await request(app).get(`/api/users/${userA.id}`).set(asTenant('test-company-b')).set('Authorization', `Bearer ${tokenB}`);
    expect(res.status).toBe(404);
  });

  test('each tenant can retrieve its own user by id', async () => {
    const res = await request(app).get(`/api/users/${userA.id}`).set(asTenant('test-company-a')).set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('alice@a.test');
  });

  test('the same email may exist in two tenants (per-tenant uniqueness)', async () => {
    const res = await request(app).post('/api/users').set(asTenant('test-company-b')).set('Authorization', `Bearer ${tokenB}`).send({ name: 'Alice in B', email: 'alice@a.test', password: PW });
    expect(res.status).toBe(201);
    const dup = await request(app).post('/api/users').set(asTenant('test-company-b')).set('Authorization', `Bearer ${tokenB}`).send({ name: 'Dup', email: 'ALICE@a.test', password: PW });
    expect(dup.status).toBe(409);
  });

  test('users are not written to the master database', async () => {
    const { getMasterConnection } = require('../src/db/masterConnection');
    const cols = (await getMasterConnection().db.listCollections().toArray()).map((c) => c.name);
    expect(cols).not.toContain('users');
  });
});

describe('input validation', () => {
  let tokenA;
  beforeAll(async () => {
    const tA = (await request(app).get('/api/tenant').set(asTenant('test-company-a'))).body.data;
    const conn = getTenantConnection({ slug: 'test-company-a', dbName: 'tenant_test-company-a' });
    const owner = await getUserModel(conn).findOne({ email: 'owner@test-company-a.test' });
    tokenA = signToken({ sub: String(owner._id), tenantId: tA.id, tenantSlug: 'test-company-a', role: 'owner' });
  });
  const post = (body) => request(app).post('/api/users').set(asTenant('test-company-a')).set('Authorization', `Bearer ${tokenA}`).send(body);

  test('rejects missing fields', async () => {
    const res = await post({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field).sort()).toEqual(['email', 'name', 'password']);
  });

  test('rejects tenant-routing fields in the body', async () => {
    const res = await post({ name: 'X', email: 'x@a.test', dbName: 'tenant_test-company-b', tenantId: 'b' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['dbName', 'tenantId']));
  });

  test('rejects operator injection', async () => {
    const res = await post({ name: { $gt: '' }, email: 'x@a.test' });
    expect(res.status).toBe(400);
  });

  test('rejects invalid JSON', async () => {
    const res = await request(app).post('/api/users').set(asTenant('test-company-a')).set('Authorization', `Bearer ${tokenA}`).set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  test('rejects invalid ObjectId', async () => {
    const res = await request(app).get('/api/users/not-an-id').set(asTenant('test-company-a')).set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_ID');
  });

  test('rejects bad pagination', async () => {
    const res = await request(app).get('/api/users?limit=1000').set(asTenant('test-company-a')).set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(400);
  });

  test('unknown route returns consistent 404', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});

describe('connection manager', () => {
  let tokenA;
  let tokenB;
  beforeAll(async () => {
    const tA = (await request(app).get('/api/tenant').set(asTenant('test-company-a'))).body.data;
    const tB = (await request(app).get('/api/tenant').set(asTenant('test-company-b'))).body.data;
    const ownerA = await getUserModel(getTenantConnection({ slug: 'test-company-a', dbName: 'tenant_test-company-a' })).findOne({ email: 'owner@test-company-a.test' });
    const ownerB = await getUserModel(getTenantConnection({ slug: 'test-company-b', dbName: 'tenant_test-company-b' })).findOne({ email: 'owner@test-company-b.test' });
    tokenA = signToken({ sub: String(ownerA._id), tenantId: tA.id, tenantSlug: 'test-company-a', role: 'owner' });
    tokenB = signToken({ sub: String(ownerB._id), tenantId: tB.id, tenantSlug: 'test-company-b', role: 'owner' });
  });

  test('connections are reused across requests', async () => {
    clearTenantConnections();
    for (let i = 0; i < 5; i++) await request(app).get('/api/users').set(asTenant('test-company-a')).set('Authorization', `Bearer ${tokenA}`);
    for (let i = 0; i < 3; i++) await request(app).get('/api/users').set(asTenant('test-company-b')).set('Authorization', `Bearer ${tokenB}`);
    expect(getStats()).toEqual({ cachedConnections: 2, created: 2, reused: 6 });
  });

  test('same handle object is returned for the same tenant', () => {
    const t = { slug: 'test-company-a', dbName: 'tenant_test-company-a' };
    expect(getTenantConnection(t)).toBe(getTenantConnection(t));
  });

  test('a tenant cannot obtain a connection cached for another tenant', () => {
    getTenantConnection({ slug: 'test-company-a', dbName: 'tenant_test-company-a' });
    expect(() => getTenantConnection({ slug: 'test-company-b', dbName: 'tenant_test-company-a' })).toThrow(/ownership mismatch/);
  });

  test.each([['admin'], ['tenantos_master'], ['local'], ['tenant_'], ['tenant_../x']])('refuses non-tenant db name %s', (dbName) => {
    expect(() => getTenantConnection({ slug: 'test-company-a', dbName })).toThrow(/Refusing/);
  });
});
