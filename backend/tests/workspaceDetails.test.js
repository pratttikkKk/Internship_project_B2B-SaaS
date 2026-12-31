'use strict';
/**
 * The plan, the user limit and the company details are only for signed-in people of that workspace.
 * Runs only against the throwaway databases created by tests/helpers.js.
 */
const request = require('supertest');
const { createApp } = require('../src/app');
const { getMasterConnection } = require('../src/db/masterConnection');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUserModel } = require('../src/models/user.model');
const { signToken } = require('../src/utils/jwt');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const A = 'test-company-a';
const B = 'test-company-b';
const COMPANY = { industry: 'Secret Industry', email: 'support@a.test', website: 'https://a.test' };

const app = createApp();
const call = (method, path, slug, token) => {
  const r = request(app)[method](path).set('X-Tenant-Slug', slug);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};
const updateTenant = (slug, update) => getMasterConnection().db.collection('tenants').updateOne({ slug }, update);
const users = (slug) => getUserModel(getTenantConnection({ slug, dbName: `tenant_${slug}` }));

async function tokenFor(slug, role) {
  const tenantId = (await call('get', '/api/tenant', slug)).body.data.id;
  const user = await users(slug).create({ name: role, email: `${role}@${slug}.test`, role });
  return signToken({ sub: String(user._id), tenantId, tenantSlug: slug, role });
}

let member;
let ownerOfB;

beforeAll(async () => {
  await setupTestDatabases();
  await updateTenant(A, { $set: { companyDetails: COMPANY } });
  member = await tokenFor(A, 'member');
  ownerOfB = await tokenFor(B, 'owner');
});
afterAll(teardownTestDatabases);

describe('GET /api/tenant (public)', () => {
  // A signed-in caller gets the same answer: the route does not look at the session.
  test.each([['signed out', false], ['signed in', true]])('%s: only what the login page needs', async (_name, signedIn) => {
    const res = await call('get', '/api/tenant', A, signedIn ? member : undefined);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual(['branding', 'id', 'name', 'slug', 'status']);
    expect(JSON.stringify(res.body)).not.toMatch(/enterprise|maxUsers|Secret Industry|support@/);
  });
});

describe('GET /api/auth/me (signed in)', () => {
  test('returns the plan and company details of the own workspace, without any permission', async () => {
    const res = await call('get', '/api/auth/me', A, member);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ role: 'member', permissions: ['users.read'] });
    expect(res.body.data.workspace).toEqual({
      subscription: { plan: 'enterprise', maxUsers: 100 },
      companyDetails: COMPANY,
    });
  });

  test('a workspace without a plan has none in the answer', async () => {
    await updateTenant(B, { $unset: { subscription: '' } });
    expect((await call('get', '/api/auth/me', B, ownerOfB)).body.data.workspace).toEqual({ companyDetails: {} });
  });

  test('is refused without a session and with one from another workspace', async () => {
    const none = await call('get', '/api/auth/me', A);
    const foreign = await call('get', '/api/auth/me', A, ownerOfB);
    expect([none.status, foreign.status]).toEqual([401, 403]);
    expect(JSON.stringify([none.body, foreign.body])).not.toMatch(/enterprise|Secret Industry/);
  });
});

test('a member cannot create a user or change the branding by calling the API directly', async () => {
  const create = await call('post', '/api/users', A, member).send({ name: 'X', email: 'x@a.test', password: 'StrongPassword123!' });
  const branding = await call('patch', '/api/tenant/branding', A, member).send({ primaryColor: '#000000' });
  expect([create.status, branding.status]).toEqual([403, 403]);
  expect(await users(A).countDocuments({ email: 'x@a.test' })).toBe(0);
});

test('the user limit still works although the public answer no longer shows it', async () => {
  const owner = await tokenFor(A, 'owner');
  await updateTenant(A, { $set: { 'subscription.maxUsers': await users(A).countDocuments() } });
  const res = await call('post', '/api/users', A, owner).send({ name: 'Y', email: 'y@a.test', password: 'StrongPassword123!' });
  expect([res.status, res.body.error.code]).toEqual([403, 'USER_LIMIT_REACHED']);
});
