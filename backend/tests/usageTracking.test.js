'use strict';
const request = require('supertest');
const { createApp } = require('../src/app');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUserModel } = require('../src/models/user.model');
const { getUsageEventModel } = require('../src/models/usage.model');
const { hashPassword } = require('../src/utils/password');
const { signToken } = require('../src/utils/jwt');
const usageService = require('../src/services/usageService');
const { drainUsageWrites } = require('../src/middleware/usageTracking');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const A = 'test-company-a';
const B = 'test-company-b';
const PASSWORD = 'StrongPassword123!';
const conn = (slug) => getTenantConnection({ slug, dbName: `tenant_${slug}` });
const Events = (slug) => getUsageEventModel(conn(slug));
const tenantIds = {};
const call = (method, path, slug, token) => {
  const r = request(app)[method](path).set('X-Tenant-Slug', slug);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};
// Usage is written after the response, so wait for the in-flight writes before reading.
const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 30));
  await drainUsageWrites();
};

let ownerA;
let tokenA;

beforeAll(async () => {
  await setupTestDatabases();
  tenantIds[A] = (await call('get', '/api/tenant', A)).body.data.id;
  tenantIds[B] = (await call('get', '/api/tenant', B)).body.data.id;
  ownerA = await getUserModel(conn(A)).create({
    name: 'Owner A', email: 'owner@a.test', role: 'owner', status: 'active', passwordHash: await hashPassword(PASSWORD),
  });
  tokenA = signToken({ sub: String(ownerA._id), tenantId: tenantIds[A], tenantSlug: A, role: 'owner' });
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
});
afterEach(() => jest.restoreAllMocks());

describe('usage tracking middleware', () => {
  test('a tenant request is recorded once, in that tenant only', async () => {
    const res = await call('get', '/api/tenant', A);
    expect(res.status).toBe(200);
    await settle();
    const events = await Events(A).find().lean();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ method: 'GET', route: '/api/tenant', statusCode: 200, userId: null });
    expect(events[0].durationMs).toBeGreaterThanOrEqual(0);
    expect(await Events(B).countDocuments()).toBe(0);
  });

  test('the logged-in user id is stored', async () => {
    await call('get', '/api/users', A, tokenA);
    await settle();
    const [event] = await Events(A).find().lean();
    expect(event).toMatchObject({ route: '/api/users', userId: String(ownerA._id) });
  });

  test('the route pattern is stored, not the raw URL', async () => {
    const res = await call('get', '/api/users/000000000000000000000001', A, tokenA);
    await settle();
    const [event] = await Events(A).find().lean();
    expect(event.route).toBe('/api/users/:id');
    expect(event.statusCode).toBe(res.status);
  });

  test('requests without a tenant (health) are not metered', async () => {
    await request(app).get('/api/health');
    await settle();
    expect(await Events(A).countDocuments()).toBe(0);
    expect(await Events(B).countDocuments()).toBe(0);
  });

  test('every request gets its own event id', async () => {
    await call('get', '/api/tenant', A);
    await call('get', '/api/tenant', A);
    await settle();
    const events = await Events(A).find().lean();
    expect(events).toHaveLength(2);
    expect(new Set(events.map((e) => e.eventId)).size).toBe(2);
  });

  test('passwords and bodies are never stored', async () => {
    await call('post', '/api/auth/login', A).send({ email: 'owner@a.test', password: PASSWORD });
    await settle();
    const events = await Events(A).find().lean();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ method: 'POST', route: '/api/auth/login' });
    expect(JSON.stringify(events[0])).not.toContain(PASSWORD);
    expect(Object.keys(events[0]).sort()).toEqual(
      ['_id', 'durationMs', 'eventId', 'method', 'occurredAt', 'route', 'statusCode', 'userId'].sort()
    );
  });
});

describe('usage tracking never breaks a request', () => {
  test('if recording keeps failing, the request still succeeds (one try plus one retry)', async () => {
    const spy = jest.spyOn(usageService, 'recordEvent').mockRejectedValue(new Error('database down'));
    const res = await call('get', '/api/tenant', A);
    expect(res.status).toBe(200);
    await settle();
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
    expect(await Events(A).countDocuments()).toBe(0);
  });

  test('a retry after a temporary failure counts the event exactly once', async () => {
    const spy = jest.spyOn(usageService, 'recordEvent').mockRejectedValueOnce(new Error('blip'));
    await call('get', '/api/tenant', A);
    await settle();
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[0][1].eventId).toBe(spy.mock.calls[1][1].eventId);
    spy.mockRestore();
    expect(await Events(A).countDocuments()).toBe(1);
  });
});