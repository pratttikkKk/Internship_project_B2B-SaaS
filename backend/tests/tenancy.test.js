'use strict';
const request = require('supertest');
const { createApp } = require('../src/app');
const { getStats, clearTenantConnections, getTenantConnection } = require('../src/db/tenantConnectionManager');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const asTenant = (slug) => ({ 'X-Tenant-Slug': slug });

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

  test('query/body tenant fields are ignored for routing', async () => {
    const res = await request(app).get('/api/tenant?slug=test-company-b&dbName=tenant_test-company-b').set(asTenant('test-company-a'));
    expect(res.body.data.slug).toBe('test-company-a');
    const noTenant = await request(app).get('/api/users?tenant=test-company-a&slug=test-company-a').set('Host', 'localhost');
    expect(noTenant.status).toBe(400);
  });
});

describe('tenant data isolation', () => {
  let userA;
  let userB;

  beforeAll(async () => {
    userA = (await request(app).post('/api/users').set(asTenant('test-company-a')).send({ name: 'Alice A', email: 'alice@a.test' })).body.data;
    userB = (await request(app).post('/api/users').set(asTenant('test-company-b')).send({ name: 'Bob B', email: 'bob@b.test' })).body.data;
  });

  test('users are created in their own tenant', () => {
    expect(userA).toMatchObject({ name: 'Alice A', email: 'alice@a.test', status: 'active' });
    expect(userB).toMatchObject({ name: 'Bob B', email: 'bob@b.test' });
  });

  test('Company A lists only its own users', async () => {
    const res = await request(app).get('/api/users').set(asTenant('test-company-a'));
    expect(res.body.data.map((u) => u.email)).toEqual(['alice@a.test']);
    expect(res.body.meta.total).toBe(1);
  });

  test('Company B lists only its own users', async () => {
    const res = await request(app).get('/api/users').set(asTenant('test-company-b'));
    expect(res.body.data.map((u) => u.email)).toEqual(['bob@b.test']);
  });

  test("Company A cannot retrieve Company B's user by id", async () => {
    const res = await request(app).get(`/api/users/${userB.id}`).set(asTenant('test-company-a'));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('USER_NOT_FOUND');
  });

  test("Company B cannot retrieve Company A's user by id", async () => {
    const res = await request(app).get(`/api/users/${userA.id}`).set(asTenant('test-company-b'));
    expect(res.status).toBe(404);
  });

  test('each tenant can retrieve its own user by id', async () => {
    const res = await request(app).get(`/api/users/${userA.id}`).set(asTenant('test-company-a'));
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('alice@a.test');
  });

  test('the same email may exist in two tenants (per-tenant uniqueness)', async () => {
    const res = await request(app).post('/api/users').set(asTenant('test-company-b')).send({ name: 'Alice in B', email: 'alice@a.test' });
    expect(res.status).toBe(201);
    const dup = await request(app).post('/api/users').set(asTenant('test-company-b')).send({ name: 'Dup', email: 'ALICE@a.test' });
    expect(dup.status).toBe(409);
  });

  test('users are not written to the master database', async () => {
    const { getMasterConnection } = require('../src/db/masterConnection');
    const cols = (await getMasterConnection().db.listCollections().toArray()).map((c) => c.name);
    expect(cols).not.toContain('users');
  });
});

describe('input validation', () => {
  const post = (body) => request(app).post('/api/users').set(asTenant('test-company-a')).send(body);

  test('rejects missing fields', async () => {
    const res = await post({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field).sort()).toEqual(['email', 'name']);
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
    const res = await request(app).post('/api/users').set(asTenant('test-company-a')).set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  test('rejects invalid ObjectId', async () => {
    const res = await request(app).get('/api/users/not-an-id').set(asTenant('test-company-a'));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_ID');
  });

  test('rejects bad pagination', async () => {
    const res = await request(app).get('/api/users?limit=1000').set(asTenant('test-company-a'));
    expect(res.status).toBe(400);
  });

  test('unknown route returns consistent 404', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});

describe('connection manager', () => {
  test('connections are reused across requests', async () => {
    clearTenantConnections();
    for (let i = 0; i < 5; i++) await request(app).get('/api/users').set(asTenant('test-company-a'));
    for (let i = 0; i < 3; i++) await request(app).get('/api/users').set(asTenant('test-company-b'));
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
