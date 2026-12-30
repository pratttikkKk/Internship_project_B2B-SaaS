'use strict';
const request = require('supertest');
const { createApp } = require('../src/app');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUserModel } = require('../src/models/user.model');
const { getRoleModel } = require('../src/models/role.model');
const { getUsageEventModel } = require('../src/models/usage.model');
const { hashPassword } = require('../src/utils/password');
const { signToken } = require('../src/utils/jwt');
const { recordEvent } = require('../src/services/usageService');
const { drainUsageWrites } = require('../src/middleware/usageTracking');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const A = 'test-company-a';
const B = 'test-company-b';
const conn = (slug) => getTenantConnection({ slug, dbName: `tenant_${slug}` });
const Events = (slug) => getUsageEventModel(conn(slug));
const tenantIds = {};
const call = (path, slug, token) => {
  const r = request(app).get(path).set('X-Tenant-Slug', slug);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};
const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 30));
  await drainUsageWrites();
};

// A fixed range in the past, so the events created by these API calls never fall inside it.
const RANGE = '?from=2020-03-01&to=2020-04-01';
let seq = 0;
const ev = (overrides = {}) => ({
  eventId: `evt-api-${String(++seq).padStart(6, '0')}`,
  method: 'GET', route: '/api/users', statusCode: 200, durationMs: 10,
  occurredAt: new Date('2020-03-01T10:00:00Z'), ...overrides,
});

let tOwnerA; let tAdminA; let tMemberA; let tBillingA; let tOwnerB;

beforeAll(async () => {
  await setupTestDatabases();
  tenantIds[A] = (await call('/api/tenant', A)).body.data.id;
  tenantIds[B] = (await call('/api/tenant', B)).body.data.id;
  const passwordHash = await hashPassword('StrongPassword123!');
  const seed = async (slug, email, role) => {
    const user = await getUserModel(conn(slug)).create({ name: role, email, role, status: 'active', passwordHash });
    return signToken({ sub: String(user._id), tenantId: tenantIds[slug], tenantSlug: slug, role });
  };
  await getRoleModel(conn(A)).create({ name: 'billing', permissions: ['usage.read'] });
  tOwnerA = await seed(A, 'owner@a.test', 'owner');
  tAdminA = await seed(A, 'admin@a.test', 'admin');
  tMemberA = await seed(A, 'member@a.test', 'member');
  tBillingA = await seed(A, 'billing@a.test', 'billing');
  tOwnerB = await seed(B, 'owner@b.test', 'owner');
  await Events(A).init();
  await Events(B).init();
});
afterAll(async () => {
  await settle();
  await teardownTestDatabases();
});
beforeEach(async () => {
  await settle();
  await Events(A).deleteMany({});
  await Events(B).deleteMany({});
  await recordEvent(conn(A), ev());
  await recordEvent(conn(A), ev({ occurredAt: new Date('2020-03-01T11:00:00Z'), statusCode: 403 }));
  await recordEvent(conn(A), ev({ method: 'POST', statusCode: 201, occurredAt: new Date('2020-03-02T09:00:00Z') }));
  await recordEvent(conn(B), ev({ route: '/api/roles' }));
});

describe('usage.read permission', () => {
  test('owner and admin are allowed by default', async () => {
    expect((await call(`/api/usage${RANGE}`, A, tOwnerA)).status).toBe(200);
    expect((await call(`/api/usage${RANGE}`, A, tAdminA)).status).toBe(200);
  });

  test('a member is refused', async () => {
    const res = await call(`/api/usage${RANGE}`, A, tMemberA);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  test('a custom role with usage.read is allowed', async () => {
    expect((await call(`/api/usage${RANGE}`, A, tBillingA)).status).toBe(200);
  });

  test('no token gives 401', async () => {
    expect((await call(`/api/usage${RANGE}`, A)).status).toBe(401);
  });
});

describe('GET /api/usage', () => {
  test('returns the totals of the range', async () => {
    const res = await call(`/api/usage${RANGE}`, A, tOwnerA);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({ total: 3, success: 2, clientErrors: 1, serverErrors: 0 });
  });

  test('a tenant sees only its own usage', async () => {
    expect((await call(`/api/usage${RANGE}`, B, tOwnerB)).body.data.total).toBe(1);
  });

  test('a token of tenant A is refused on tenant B', async () => {
    const res = await call(`/api/usage${RANGE}`, B, tOwnerA);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TENANT_MISMATCH');
  });

  test.each([
    ['?from=garbage'],
    ['?from=2020-05-01&to=2020-04-01'],
    ['?from=2018-01-01&to=2020-01-01'],
  ])('%s gives 400 VALIDATION_ERROR', async (query) => {
    const res = await call(`/api/usage${query}`, A, tOwnerA);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('the raw events are never exposed', async () => {
    const res = await call(`/api/usage${RANGE}`, A, tOwnerA);
    expect(JSON.stringify(res.body)).not.toContain('evt-api-');
    expect(JSON.stringify(res.body)).not.toContain('eventId');
  });
});

describe('GET /api/usage/daily and /endpoints', () => {
  test('daily groups by day', async () => {
    const res = await call(`/api/usage/daily${RANGE}`, A, tOwnerA);
    expect(res.body.data.days).toEqual([
      { date: '2020-03-01', count: 2, errors: 1 },
      { date: '2020-03-02', count: 1, errors: 0 },
    ]);
  });

  test('endpoints are sorted by use and honour the limit', async () => {
    const res = await call(`/api/usage/endpoints${RANGE}`, A, tOwnerA);
    expect(res.body.data.endpoints[0]).toMatchObject({ method: 'GET', route: '/api/users', count: 2, errors: 1 });
    expect(res.body.data.endpoints).toHaveLength(2);
    const limited = await call(`/api/usage/endpoints${RANGE}&limit=1`, A, tOwnerA);
    expect(limited.body.data.endpoints).toHaveLength(1);
  });
});