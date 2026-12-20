'use strict';
/**
 * Week 2 Task 2: tenant-specific user CRUD, role safety and cross-tenant isolation.
 * Runs only against the throwaway test databases created by tests/helpers.js
 * (tenantos_test_master, tenant_test-company-a, tenant_test-company-b).
 */
process.env.RATE_LIMIT_LOGIN_MAX = '100';

const request = require('supertest');
const { createApp } = require('../src/app');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getMasterConnection } = require('../src/db/masterConnection');
const { getUserModel } = require('../src/models/user.model');
const { getRoleModel, ALL_PERMISSIONS } = require('../src/models/role.model');
const { hashPassword, verifyPassword } = require('../src/utils/password');
const { signToken } = require('../src/utils/jwt');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const A = 'test-company-a';
const B = 'test-company-b';
const PW = 'StrongPassword123!';
const NEW_PW = 'AnotherStrong456#';

const conn = (slug) => getTenantConnection({ slug, dbName: `tenant_${slug}` });
const tenantIds = {};
const tokenFor = (user, slug, overrides = {}) => signToken({
  sub: String(user._id || user.id), tenantId: tenantIds[slug], tenantSlug: slug, role: user.role, ...overrides,
});
const call = (method, path, slug, token) => {
  const r = request(app)[method](path).set('X-Tenant-Slug', slug);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};
const login = (slug, email, password) => call('post', '/api/auth/login', slug).send({ email, password });

let hash;
const seed = (slug, name, email, role) => getUserModel(conn(slug)).create({ name, email, role, status: 'active', passwordHash: hash });

let ownerA; let adminA; let memberA; let ownerB; let memberB;
let tOwnerA; let tAdminA; let tMemberA; let tOwnerB;

beforeAll(async () => {
  await setupTestDatabases();
  tenantIds[A] = (await call('get', '/api/tenant', A)).body.data.id;
  tenantIds[B] = (await call('get', '/api/tenant', B)).body.data.id;
  hash = await hashPassword(PW);
  ownerA = await seed(A, 'Owner A', 'owner@a.test', 'owner');
  adminA = await seed(A, 'Admin A', 'admin@a.test', 'admin');
  memberA = await seed(A, 'Member A', 'member@a.test', 'member');
  ownerB = await seed(B, 'Owner B', 'owner@b.test', 'owner');
  memberB = await seed(B, 'Member B', 'member@b.test', 'member');
  tOwnerA = tokenFor(ownerA, A);
  tAdminA = tokenFor(adminA, A);
  tMemberA = tokenFor(memberA, A);
  tOwnerB = tokenFor(ownerB, B);
});
afterAll(teardownTestDatabases);

const createInA = (token, body) => call('post', '/api/users', A, token).send({ password: PW, ...body });

describe('POST /api/users (administrator-created employees)', () => {
  test('creates an employee whose hashed password works for login', async () => {
    const res = await createInA(tOwnerA, { name: 'Emp One', email: 'Emp1@A.test' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: 'Emp One', email: 'emp1@a.test', role: 'member', status: 'active' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|scrypt|StrongPassword/);

    const stored = await getUserModel(conn(A)).findById(res.body.data.id).select('+passwordHash');
    expect(stored.passwordHash).toMatch(/^scrypt\$/);
    expect(stored.passwordHash).not.toContain(PW);
    expect(await verifyPassword(PW, stored.passwordHash)).toBe(true);

    const auth = await login(A, 'emp1@a.test', PW);
    expect(auth.status).toBe(200);
    const me = await call('get', '/api/auth/me', A, auth.body.data.token);
    expect(me.body.data).toMatchObject({ email: 'emp1@a.test', role: 'member' });
  });

  test('requires a password that meets the password policy', async () => {
    const missing = await call('post', '/api/users', A, tOwnerA).send({ name: 'No Pw', email: 'nopw@a.test' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.details.map((d) => d.field)).toContain('password');
    for (const password of ['short1!A', 'alllowercaseletters', 12345678901234]) {
      const weak = await createInA(tOwnerA, { name: 'Weak', email: 'weak@a.test', password });
      expect(weak.status).toBe(400);
      expect(weak.body.error.details.map((d) => d.field)).toContain('password');
    }
  });

  test('rejects unknown fields, raw hashes, tenant routing fields and invalid roles', async () => {
    const res = await createInA(tOwnerA, { name: 'X', email: 'x@a.test', passwordHash: 'scrypt$x', tenantId: 'b', dbName: 'admin', role: 'superadmin' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['passwordHash', 'tenantId', 'dbName', 'role']));
  });

  test('admins cannot create owners but can create admins and members', async () => {
    const owner = await createInA(tAdminA, { name: 'Sneaky', email: 'sneaky@a.test', role: 'owner' });
    expect(owner.status).toBe(403);
    expect(owner.body.error.code).toBe('FORBIDDEN');
    expect(await getUserModel(conn(A)).findOne({ email: 'sneaky@a.test' })).toBeNull();
    expect((await createInA(tAdminA, { name: 'New Admin', email: 'newadmin@a.test', role: 'admin' })).status).toBe(201);
    expect((await createInA(tAdminA, { name: 'New Member', email: 'newmember@a.test' })).status).toBe(201);
  });

  test('members without users.create are refused', async () => {
    const res = await createInA(tMemberA, { name: 'M', email: 'm2@a.test' });
    expect(res.status).toBe(403);
  });

  test('duplicate email in the same tenant returns 409', async () => {
    const res = await createInA(tOwnerA, { name: 'Dup', email: 'MEMBER@a.test' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE');
  });
});

describe('PATCH /api/users/:id', () => {
  const patch = (token, id, body) => call('patch', `/api/users/${id}`, A, token).send(body);
  let target;
  beforeAll(async () => {
    target = (await createInA(tOwnerA, { name: 'Target', email: 'target@a.test' })).body.data;
  });

  test('updates permitted fields and never returns the hash', async () => {
    const res = await patch(tOwnerA, target.id, { name: 'Target Renamed', email: 'Renamed@a.test' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: target.id, name: 'Target Renamed', email: 'renamed@a.test' });
    expect(res.body.data).not.toHaveProperty('passwordHash');
  });

  test('password reset is hashed: the old password stops working, the new one works', async () => {
    const res = await patch(tOwnerA, target.id, { password: NEW_PW });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|scrypt/);
    expect((await login(A, 'renamed@a.test', PW)).status).toBe(401);
    expect((await login(A, 'renamed@a.test', NEW_PW)).status).toBe(200);
  });

  test('admins cannot modify owners or promote anyone to owner', async () => {
    const editOwner = await patch(tAdminA, ownerA._id, { name: 'Hijacked' });
    expect(editOwner.status).toBe(403);
    const promote = await patch(tAdminA, target.id, { role: 'owner' });
    expect(promote.status).toBe(403);
    expect((await getUserModel(conn(A)).findById(target.id)).role).toBe('member');
    expect((await getUserModel(conn(A)).findById(ownerA._id)).name).toBe('Owner A');
  });

  test('admins can promote a member to admin', async () => {
    const res = await patch(tAdminA, target.id, { role: 'admin' });
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('admin');
  });

  test('users cannot change their own role or status, but can change their own name', async () => {
    expect((await patch(tOwnerA, ownerA._id, { role: 'member' })).status).toBe(403);
    expect((await patch(tOwnerA, ownerA._id, { status: 'inactive' })).status).toBe(403);
    const rename = await patch(tOwnerA, ownerA._id, { name: 'Owner A' });
    expect(rename.status).toBe(200);
  });

  test('an owner can demote another owner while one active owner remains', async () => {
    const second = (await createInA(tOwnerA, { name: 'Second Owner', email: 'owner2@a.test', role: 'owner' })).body.data;
    const res = await patch(tOwnerA, second.id, { role: 'admin' });
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('admin');
  });

  test('deactivating a user immediately invalidates their token', async () => {
    const emp = (await createInA(tOwnerA, { name: 'Temp', email: 'temp@a.test' })).body.data;
    const token = (await login(A, 'temp@a.test', PW)).body.data.token;
    expect((await call('get', '/api/auth/me', A, token)).status).toBe(200);
    expect((await patch(tOwnerA, emp.id, { status: 'inactive' })).status).toBe(200);
    expect((await call('get', '/api/auth/me', A, token)).status).toBe(401);
    expect((await login(A, 'temp@a.test', PW)).status).toBe(401);
  });

  test('validation and error handling', async () => {
    expect((await patch(tOwnerA, target.id, { email: 'member@a.test' })).body.error.code).toBe('DUPLICATE');
    expect((await patch(tOwnerA, 'not-an-id', { name: 'x' })).body.error.code).toBe('INVALID_ID');
    const missing = await patch(tOwnerA, '0123456789abcdef01234567', { name: 'x' });
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('USER_NOT_FOUND');
    expect((await patch(tOwnerA, target.id, {})).status).toBe(400);
    const unknown = await patch(tOwnerA, target.id, { passwordHash: 'x', _id: 'y', tenantId: 'z' });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['passwordHash', '_id', 'tenantId']));
    expect((await patch(tOwnerA, target.id, { email: { $ne: null } })).status).toBe(400);
    expect((await patch(tOwnerA, target.id, { status: 'deleted' })).status).toBe(400);
    expect((await patch(tOwnerA, target.id, { password: 'weak' })).status).toBe(400);
  });

  test('members without users.update are refused', async () => {
    expect((await patch(tMemberA, target.id, { name: 'x' })).status).toBe(403);
  });
});

describe('DELETE /api/users/:id', () => {
  const del = (token, id) => call('delete', `/api/users/${id}`, A, token);

  test('users cannot delete themselves', async () => {
    const res = await del(tOwnerA, ownerA._id);
    expect(res.status).toBe(403);
    expect(await getUserModel(conn(A)).findById(ownerA._id)).not.toBeNull();
  });

  test('admins cannot delete owners', async () => {
    expect((await del(tAdminA, ownerA._id)).status).toBe(403);
  });

  test('members without users.delete are refused', async () => {
    expect((await del(tMemberA, adminA._id)).status).toBe(403);
  });

  test('deleting a user removes the record and revokes access', async () => {
    const emp = (await createInA(tOwnerA, { name: 'Leaver', email: 'leaver@a.test' })).body.data;
    const token = (await login(A, 'leaver@a.test', PW)).body.data.token;
    const res = await del(tOwnerA, emp.id);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: emp.id });
    expect((await call('get', `/api/users/${emp.id}`, A, tOwnerA)).status).toBe(404);
    expect((await call('get', '/api/auth/me', A, token)).status).toBe(401);
    expect((await login(A, 'leaver@a.test', PW)).status).toBe(401);
  });

  test('missing and malformed ids', async () => {
    expect((await del(tOwnerA, '0123456789abcdef01234567')).status).toBe(404);
    expect((await del(tOwnerA, 'abc')).body.error.code).toBe('INVALID_ID');
  });
});

describe('cross-tenant isolation', () => {
  test("Tenant A cannot read, update or delete Tenant B's users by id", async () => {
    const id = String(memberB._id);
    expect((await call('get', `/api/users/${id}`, A, tOwnerA)).status).toBe(404);
    expect((await call('patch', `/api/users/${id}`, A, tOwnerA).send({ name: 'Pwned', role: 'admin' })).status).toBe(404);
    expect((await call('delete', `/api/users/${id}`, A, tOwnerA)).status).toBe(404);

    const stillThere = await getUserModel(conn(B)).findById(id);
    expect(stillThere).toMatchObject({ name: 'Member B', role: 'member', status: 'active' });
  });

  test("Tenant A's token is rejected on Tenant B's host for every user operation", async () => {
    const id = String(memberB._id);
    const attempts = [
      call('get', '/api/users', B, tOwnerA),
      call('get', `/api/users/${id}`, B, tOwnerA),
      call('post', '/api/users', B, tOwnerA).send({ name: 'X', email: 'x@b.test', password: PW }),
      call('patch', `/api/users/${id}`, B, tOwnerA).send({ name: 'Pwned' }),
      call('delete', `/api/users/${id}`, B, tOwnerA),
      call('delete', '/api/roles/anything', B, tOwnerA),
    ];
    for (const res of await Promise.all(attempts)) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('TENANT_MISMATCH');
    }
    expect(await getUserModel(conn(B)).findById(id)).toMatchObject({ name: 'Member B' });
  });

  test('tokens mixing one tenant id with another tenant slug are rejected', async () => {
    const mixed = tokenFor(ownerA, A, { tenantId: tenantIds[B] });
    expect((await call('get', '/api/users', A, mixed)).body.error.code).toBe('TENANT_MISMATCH');
    expect((await call('get', '/api/users', B, mixed)).body.error.code).toBe('TENANT_MISMATCH');
  });

  test("a Tenant B user id in a Tenant A token finds nothing in Tenant A", async () => {
    const forged = tokenFor(ownerB, A); // valid A claims, but sub is a B user
    expect((await call('get', '/api/users', A, forged)).status).toBe(401);
  });

  test("Tenant A cannot modify or delete Tenant B's roles", async () => {
    const created = await call('post', '/api/roles', B, tOwnerB).send({ name: 'auditor', permissions: ['users.read'] });
    expect(created.status).toBe(201);

    expect((await call('patch', '/api/roles/auditor', A, tOwnerA).send({ permissions: ['users.read', 'users.create'] })).status).toBe(404);
    expect((await call('delete', '/api/roles/auditor', A, tOwnerA)).status).toBe(404);

    const roleB = await getRoleModel(conn(B)).findOne({ name: 'auditor' });
    expect(roleB.permissions).toEqual(['users.read']);
  });

  test('no user or role data is written to the master database', async () => {
    const cols = (await getMasterConnection().db.listCollections().toArray()).map((c) => c.name);
    expect(cols).not.toContain('users');
    expect(cols).not.toContain('roles');
  });
});

describe('role safety', () => {
  const roleCall = (method, name, token = tOwnerA) => call(method, `/api/roles/${encodeURIComponent(name)}`, A, token);

  test('built-in role names are reserved for custom role creation', async () => {
    for (const name of ['owner', 'Admin', ' member ']) {
      const res = await call('post', '/api/roles', A, tOwnerA).send({ name, permissions: [] });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ROLE_RESERVED');
    }
    expect(await getRoleModel(conn(A)).countDocuments({ name: { $in: ['owner', 'admin', 'member'] } })).toBe(0);
  });

  test('built-in roles cannot be modified or deleted, even with no stored document', async () => {
    for (const name of ['owner', 'admin', 'member']) {
      const upd = await roleCall('patch', name).send({ permissions: [] });
      expect(upd.status).toBe(403);
      // The actor is an owner, so editing "owner" is caught first by the existing own-role rule.
      expect(upd.body.error.code).toBe(name === 'owner' ? 'FORBIDDEN' : 'SYSTEM_ROLE');
      const del = await roleCall('delete', name);
      expect(del.status).toBe(403);
      expect(del.body.error.code).toBe('SYSTEM_ROLE');
    }
  });

  test('any role marked isSystem is protected from modification and deletion', async () => {
    await getRoleModel(conn(A)).create({ name: 'platform-ops', permissions: ['users.read'], isSystem: true });
    const upd = await roleCall('patch', 'platform-ops').send({ permissions: [] });
    expect(upd.body.error.code).toBe('SYSTEM_ROLE');
    const del = await roleCall('delete', 'platform-ops');
    expect(del.body.error.code).toBe('SYSTEM_ROLE');
    const doc = await getRoleModel(conn(A)).findOne({ name: 'platform-ops' });
    expect(doc.permissions).toEqual(['users.read']);
  });

  test('custom roles can still be updated and deleted', async () => {
    expect((await call('post', '/api/roles', A, tOwnerA).send({ name: 'reviewer', permissions: ['users.read'] })).status).toBe(201);
    const upd = await roleCall('patch', 'reviewer').send({ permissions: ['users.read', 'roles.read'] });
    expect(upd.status).toBe(200);
    expect(upd.body.data.permissions).toEqual(['users.read', 'roles.read']);
    const del = await roleCall('delete', 'reviewer');
    expect(del.status).toBe(200);
    expect(del.body.data).toEqual({ name: 'reviewer' });
    expect((await roleCall('delete', 'reviewer')).status).toBe(404);
  });

  test('roles still assigned to users cannot be deleted', async () => {
    await call('post', '/api/roles', A, tOwnerA).send({ name: 'legacy-role', permissions: ['users.read'] });
    // Custom roles are not assignable through the API yet; simulate existing data directly.
    const users = conn(A).db.collection('users');
    const { insertedId } = await users.insertOne({ name: 'Legacy', email: 'legacy@a.test', role: 'legacy-role', status: 'active' });
    const res = await roleCall('delete', 'legacy-role');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ROLE_IN_USE');
    await users.deleteOne({ _id: insertedId });
    expect((await roleCall('delete', 'legacy-role')).status).toBe(200);
  });

  test('users without roles.manage cannot delete roles', async () => {
    await call('post', '/api/roles', A, tOwnerA).send({ name: 'temp-role', permissions: [] });
    expect((await roleCall('delete', 'temp-role', tAdminA)).status).toBe(403);
    expect(await getRoleModel(conn(A)).findOne({ name: 'temp-role' })).not.toBeNull();
  });
});

describe('last active owner protection (defence in depth)', () => {
  // With the default roles only an owner holds every permission, so the only way an actor other
  // than the last owner can reach this guard is an elevated stored role. Simulate one in Tenant B.
  let adminB;
  let tAdminB;
  beforeAll(async () => {
    await getRoleModel(conn(B)).create({ name: 'admin', permissions: [...ALL_PERMISSIONS], isSystem: true });
    adminB = await seed(B, 'Admin B', 'admin@b.test', 'admin');
    tAdminB = tokenFor(adminB, B);
  });

  test('the last active owner cannot be demoted, deactivated or deleted', async () => {
    const id = String(ownerB._id);
    for (const res of [
      await call('patch', `/api/users/${id}`, B, tAdminB).send({ role: 'admin' }),
      await call('patch', `/api/users/${id}`, B, tAdminB).send({ status: 'inactive' }),
      await call('delete', `/api/users/${id}`, B, tAdminB),
    ]) {
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('LAST_OWNER');
    }
    expect(await getUserModel(conn(B)).findById(id)).toMatchObject({ role: 'owner', status: 'active' });
  });
});
