'use strict';
/**
 * GET /api/permissions and GET /api/roles/:name.
 * Runs only against the throwaway databases created by tests/helpers.js.
 */
const request = require('supertest');
const { createApp } = require('../src/app');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUserModel } = require('../src/models/user.model');
const {
  getRoleModel, ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, PERMISSION_DESCRIPTIONS,
} = require('../src/models/role.model');
const { signToken } = require('../src/utils/jwt');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const A = 'test-company-a';
const B = 'test-company-b';
const conn = (slug) => getTenantConnection({ slug, dbName: `tenant_${slug}` });
const get = (path, slug, token) => request(app).get(path).set('X-Tenant-Slug', slug).set('Authorization', `Bearer ${token}`);

const tokens = {};
beforeAll(async () => {
  await setupTestDatabases();
  for (const slug of [A, B]) {
    const tenantId = (await request(app).get('/api/tenant').set('X-Tenant-Slug', slug)).body.data.id;
    tokens[slug] = {};
    for (const role of ['owner', 'admin', 'member']) {
      const user = await getUserModel(conn(slug)).create({ name: 'U', email: `${role}@x.test`, role });
      tokens[slug][role] = signToken({ sub: String(user._id), tenantId, tenantSlug: slug, role });
    }
  }
});
afterAll(teardownTestDatabases);
afterEach(async () => {
  for (const slug of [A, B]) await getRoleModel(conn(slug)).deleteMany({});
});

describe('GET /api/permissions', () => {
  test('every permission has a description', () => {
    expect(Object.keys(PERMISSION_DESCRIPTIONS).sort()).toEqual([...ALL_PERMISSIONS].sort());
    Object.values(PERMISSION_DESCRIPTIONS).forEach((d) => expect(d).toMatch(/\S/));
  });

  test.each(['owner', 'admin'])('an %s sees all of them, and only branding.manage is owner-only', async (role) => {
    const res = await get('/api/permissions', A, tokens[A][role]);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(ALL_PERMISSIONS.map((name) => ({
      name, description: PERMISSION_DESCRIPTIONS[name], ownerOnly: name === 'branding.manage',
    })));
  });

  test('a member is refused', async () => {
    expect((await get('/api/permissions', A, tokens[A].member)).status).toBe(403);
  });
});

describe('GET /api/roles/:name', () => {
  test('returns a custom role, however its name is written', async () => {
    await getRoleModel(conn(A)).create({ name: 'auditor', permissions: ['users.read', 'roles.read'] });
    for (const name of ['auditor', '%20AUDITOR%20']) {
      const res = await get(`/api/roles/${name}`, A, tokens[A].admin);
      expect([res.status, res.body.data]).toMatchObject([200, { name: 'auditor', permissions: ['users.read', 'roles.read'], isSystem: false }]);
      expect(res.body.data).not.toHaveProperty('_id');
    }
  });

  test.each(Object.keys(DEFAULT_ROLE_PERMISSIONS))('returns the defaults of %s when the tenant has no document for it', async (name) => {
    const res = await get(`/api/roles/${name}`, A, tokens[A].owner);
    expect([res.status, res.body.data]).toEqual([200, { name, permissions: DEFAULT_ROLE_PERMISSIONS[name], isSystem: true }]);
  });

  test('a stored built-in role wins over the defaults', async () => {
    await getRoleModel(conn(A)).create({ name: 'member', permissions: ['users.read', 'users.create'], isSystem: true });
    const res = await get('/api/roles/member', A, tokens[A].owner);
    expect(res.body.data).toMatchObject({ name: 'member', permissions: ['users.read', 'users.create'], isSystem: true });
    expect(res.body.data.id).toMatch(/^[0-9a-f]{24}$/);
  });

  test.each(['ghost', 'constructor', '__proto__', 'toString'])('%s is not a role', async (name) => {
    const res = await get(`/api/roles/${name}`, A, tokens[A].owner);
    expect([res.status, res.body.error.code]).toEqual([404, 'ROLE_NOT_FOUND']);
  });

  test("another company's role is not found", async () => {
    await getRoleModel(conn(B)).create({ name: 'b-only', permissions: ['users.read'] });
    expect((await get('/api/roles/b-only', B, tokens[B].owner)).status).toBe(200);
    expect((await get('/api/roles/b-only', A, tokens[A].owner)).body.error.code).toBe('ROLE_NOT_FOUND');
  });

  test('a member is refused', async () => {
    expect((await get('/api/roles/member', A, tokens[A].member)).status).toBe(403);
  });
});
