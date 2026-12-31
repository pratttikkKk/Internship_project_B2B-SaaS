'use strict';
/**
 * Every API route must be public on purpose, open to any signed-in user on purpose, or guarded by
 * a permission. A route added without a decision here fails this suite.
 * Runs only against the throwaway databases created by tests/helpers.js.
 */
const request = require('supertest');
const { createApp } = require('../src/app');
const router = require('../src/routes');
const tenantContext = require('../src/middleware/tenantContext');
const { authenticate } = require('../src/middleware/auth');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUserModel } = require('../src/models/user.model');
const { getRoleModel } = require('../src/models/role.model');
const { signToken } = require('../src/utils/jwt');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const A = 'test-company-a';
const B = 'test-company-b';

const PUBLIC = ['GET /health', 'POST /companies/register', 'GET /tenant', 'POST /auth/login', 'POST /invitations/accept'];
const SIGNED_IN = ['GET /auth/me', 'POST /auth/password'];
const GUARDED = {
  'PATCH /tenant/branding': 'branding.manage',
  'GET /users': 'users.read',
  'POST /users': 'users.create',
  'GET /users/:id': 'users.read',
  'PATCH /users/:id': 'users.update',
  'DELETE /users/:id': 'users.delete',
  'GET /permissions': 'roles.read',
  'GET /roles': 'roles.read',
  'GET /roles/:name': 'roles.read',
  'POST /roles': 'roles.manage',
  'PATCH /roles/:name': 'roles.manage',
  'DELETE /roles/:name': 'roles.manage',
  'GET /invitations': 'users.create',
  'POST /invitations': 'users.create',
  'DELETE /invitations/:id': 'users.create',
};

/** "METHOD /path" -> its handlers, in order, as registered on the real router. */
const routes = new Map(router.stack.filter((layer) => layer.route).flatMap(({ route }) => (
  Object.keys(route.methods).map((method) => [
    `${method.toUpperCase()} ${route.path}`,
    route.stack.filter((l) => !l.method || l.method === method).map((l) => l.handle),
  ])
)));

describe('structure', () => {
  test('every route is in exactly one group, and no group names a missing route', () => {
    expect([...routes.keys()].sort()).toEqual([...PUBLIC, ...SIGNED_IN, ...Object.keys(GUARDED)].sort());
  });

  test('the router has only routes: middleware or a nested router would not be checked here', () => {
    expect(router.stack.filter((layer) => !layer.route)).toEqual([]);
  });

  test('accepting an invitation is public, but resolves the tenant and is rate-limited', () => {
    const [first, second] = routes.get('POST /invitations/accept');
    expect(first).toBe(tenantContext);
    expect(second.name).toBe('rateLimiter');
  });

  test.each(SIGNED_IN)('%s resolves the tenant, then the session', (route) => {
    expect(routes.get(route).slice(0, 2)).toEqual([tenantContext, authenticate]);
  });

  test.each(Object.keys(GUARDED))('%s resolves the tenant, then the session, then the permission', (route) => {
    const [first, second, third] = routes.get(route);
    expect([first, second]).toEqual([tenantContext, authenticate]);
    expect(third.name).toBe('permissionGuard');
  });
});

describe('behaviour', () => {
  const app = createApp();
  let nobody; // signed in to A with a role that has no permissions
  let ownerOfB;

  beforeAll(async () => {
    await setupTestDatabases();
    const tokenFor = async (slug, role) => {
      const db = getTenantConnection({ slug, dbName: `tenant_${slug}` });
      if (role === 'no-permissions') await getRoleModel(db).create({ name: role, permissions: [] });
      const user = await getUserModel(db).create({ name: 'U', email: `u@${slug}.test`, role });
      const tenant = (await request(app).get('/api/tenant').set('X-Tenant-Slug', slug)).body.data;
      return signToken({ sub: String(user._id), tenantId: tenant.id, tenantSlug: slug, role });
    };
    nobody = await tokenFor(A, 'no-permissions');
    ownerOfB = await tokenFor(B, 'owner');
  });
  afterAll(teardownTestDatabases);

  const send = async (route, token) => {
    const [method, path] = route.split(' ');
    const url = `/api${path.replace(':id', '64b000000000000000000001').replace(':name', 'some-role')}`;
    const req = request(app)[method.toLowerCase()](url).set('X-Tenant-Slug', A);
    const res = await (token ? req.set('Authorization', `Bearer ${token}`) : req);
    return [res.status, res.body.error];
  };

  test.each([...SIGNED_IN, ...Object.keys(GUARDED)])('%s refuses a missing and a foreign session', async (route) => {
    expect(await send(route)).toMatchObject([401, { code: 'AUTH_REQUIRED' }]);
    expect(await send(route, ownerOfB)).toMatchObject([403, { code: 'TENANT_MISMATCH' }]);
  });

  test.each(Object.entries(GUARDED))('%s needs %s', async (route, permission) => {
    expect(await send(route, nobody)).toEqual([403, { code: 'FORBIDDEN', message: `Missing required permission: ${permission}` }]);
  });
});
