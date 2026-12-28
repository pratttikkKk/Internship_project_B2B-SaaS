'use strict';
/**
 * One test per bug that was found after the feature itself was finished.
 * Runs only against the throwaway databases created by tests/helpers.js.
 */
process.env.RATE_LIMIT_INVITE_ACCEPT_MAX = '3';
process.env.TRUST_PROXY = 'loopback'; // lets a test choose the client address

const { execFile } = require('child_process');
const path = require('path');
const { promisify } = require('util');
const request = require('supertest');
const { createApp } = require('../src/app');
const master = require('../src/db/masterConnection');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUserModel } = require('../src/models/user.model');
const { redactMongoUri } = require('../src/utils/redactUri');
const { signToken } = require('../src/utils/jwt');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const SLUG = 'test-company-a';
const users = () => getUserModel(getTenantConnection({ slug: SLUG, dbName: `tenant_${SLUG}` }));
let token;
const call = (method, url) => request(app)[method](url).set('X-Tenant-Slug', SLUG).set('Authorization', `Bearer ${token}`);

beforeAll(async () => {
  await setupTestDatabases();
  const tenantId = (await request(app).get('/api/tenant').set('X-Tenant-Slug', SLUG)).body.data.id;
  await users().init();
  const owner = await users().create({ name: 'Owner', email: 'owner@a.test', role: 'owner' });
  token = signToken({ sub: String(owner._id), tenantId, tenantSlug: SLUG, role: 'owner' });
});
afterAll(teardownTestDatabases);

test('every user is listed exactly once, also when many were created at the same moment', async () => {
  const createdAt = new Date();
  await users().collection.insertMany(Array.from({ length: 120 }, (_, i) => (
    { name: `U${i}`, email: `u${i}@a.test`, role: 'member', status: 'active', createdAt }
  )));
  const ids = [];
  for (const skip of [0, 50, 100]) {
    ids.push(...(await call('get', `/api/users?limit=50&skip=${skip}`)).body.data.map((u) => u.id));
  }
  expect(ids).toHaveLength(121);
  expect(new Set(ids).size).toBe(121);
});

test('one IPv6 user cannot avoid a limit by changing address inside their own network', async () => {
  const accept = async (ip) => (await request(app).post('/api/invitations/accept').set('X-Tenant-Slug', SLUG)
    .set('X-Forwarded-For', ip).send({ token: 'x'.repeat(43), name: 'X', password: 'StrongPassword123!' })).status;
  const statuses = [];
  for (let i = 1; i <= 4; i += 1) statuses.push(await accept(`2001:db8:1:1::${i}`));
  expect(statuses).toEqual([404, 404, 404, 429]);
  expect(await accept('2001:db8:1:2::1')).toBe(404); // another network has its own counter
});

test('a role name that a browser cannot address is refused', async () => {
  const res = await call('post', '/api/roles').send({ name: ' .. ', permissions: [] });
  expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_ERROR']);
});

test.each([[{ toString: 1, valueOf: 1 }], [null], [5]])('the permission %p is bad input, not a server error', async (permission) => {
  const res = await call('post', '/api/roles').send({ name: 'odd', permissions: [permission] });
  expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_ERROR']);
});

describe('redactMongoUri', () => {
  test.each([
    ['mongodb+srv://bob:Se%40cret@c.example/db', 'mongodb+srv://bob:****@c.example'],
    ['mongodb+srv://bob:Se/cret@c.example/db', 'mongodb+srv://bob:****@c.example'],
    ['mongodb+srv://bob:Se@cret@c.example/db', 'mongodb+srv://bob:****@c.example'],
    ['mongodb+srv://bob:Se?cret@c.example/db', 'mongodb+srv://bob:****@c.example'],
    ['mongodb://Se/cret:x@c.example', 'mongodb://****@c.example'],
    ['mongodb://bob:Secret', '(invalid MongoDB URI)'], // the host is missing
    ['mongodb://127.0.0.1:27017', 'mongodb://127.0.0.1:27017'],
    ['mongodb://[::1]:27017/db', 'mongodb://[::1]:27017'],
    ['mongodb://bob:x@a.example:1,b.example:2/?w=1', 'mongodb://bob:****@a.example:1,b.example:2'],
    [undefined, '(invalid MongoDB URI)'],
  ])('%s', (uri, expected) => expect(redactMongoUri(uri)).toBe(expected));
});

test('seeding again does not bring back a logo that the owner removed', async () => {
  if (process.env.MONGO_URI !== process.env.TEST_MONGO_URI) throw new Error('Refusing to seed: not the in-memory MongoDB');
  const MASTER_DB_NAME = 'tenantos_test_seed_logo';
  const seed = () => promisify(execFile)(process.execPath, ['scripts/seed.js'], {
    cwd: path.join(__dirname, '..'), env: { ...process.env, MASTER_DB_NAME },
  });
  const registry = master.getMasterConnection().useDb(MASTER_DB_NAME).collection('tenants');
  await seed();
  // What PATCH /api/tenant/branding { logoUrl: null } writes.
  await registry.updateOne({ slug: 'acme' }, { $unset: { 'branding.logoUrl': '' }, $set: { updatedAt: new Date() } });
  await seed();
  const { branding } = await registry.findOne({ slug: 'acme' });
  expect(branding.logo).toBe('ACME');
  expect(branding.logoUrl).toBeUndefined();
});
