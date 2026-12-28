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
const { withOwnerLock, LOCK_COLLECTION, LOCK_ID } = require('../src/services/ownerLock');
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
    const res = await createInA(tOwnerA, { name: 'X', email: 'x@a.test', passwordHash: 'scrypt$x', tenantId: 'b', dbName: 'admin', role: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['passwordHash', 'tenantId', 'dbName', 'role']));
    // Whether a role name exists is looked up in the tenant once the request is well-formed.
    const unknownRole = await createInA(tOwnerA, { name: 'X', email: 'x@a.test', role: 'superadmin' });
    expect(unknownRole.status).toBe(400);
    expect(unknownRole.body.error.details.map((d) => d.field)).toEqual(['role']);
    expect(await getUserModel(conn(A)).exists({ email: 'x@a.test' })).toBeNull();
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

// Each caller could do this if the route did not check the permission: no other rule refuses them.
// The message is checked so that a refusal by another rule cannot pass for this one.
describe('route permissions', () => {
  const expectMissing = (res, permission) => expect([res.status, res.body.error]).toEqual(
    [403, { code: 'FORBIDDEN', message: `Missing required permission: ${permission}` }]
  );
  let other; // a second member: members hold every permission of the member role
  let tNoPermissions;

  beforeAll(async () => {
    other = await seed(A, 'Other Member', 'other@a.test', 'member');
    // Every built-in role has users.read, so reading needs a role without permissions.
    await getRoleModel(conn(A)).create([
      { name: 'no-permissions', permissions: [] },
      { name: 'guarded', permissions: ['users.read'] },
    ]);
    tNoPermissions = tokenFor(await seed(A, 'Nobody', 'nobody@a.test', 'no-permissions'), A);
  });
  afterAll(async () => {
    await getUserModel(conn(A)).deleteMany({ email: { $in: ['other@a.test', 'nobody@a.test'] } });
    await getRoleModel(conn(A)).deleteMany({ name: { $in: ['no-permissions', 'guarded'] } });
  });

  test('GET /users and GET /users/:id need users.read', async () => {
    for (const path of ['/api/users', `/api/users/${other._id}`]) {
      expectMissing(await call('get', path, A, tNoPermissions), 'users.read');
      expect((await call('get', path, A, tMemberA)).status).toBe(200);
    }
  });

  test('a member cannot update another member without users.update', async () => {
    expectMissing(await call('patch', `/api/users/${other._id}`, A, tMemberA).send({ name: 'Changed' }), 'users.update');
    expect((await getUserModel(conn(A)).findById(other._id)).name).toBe('Other Member');
  });

  test('a member cannot delete another member without users.delete', async () => {
    expectMissing(await call('delete', `/api/users/${other._id}`, A, tMemberA), 'users.delete');
    expect(await getUserModel(conn(A)).findById(other._id)).not.toBeNull();
  });

  test('admins and members cannot update a role without roles.manage', async () => {
    for (const token of [tAdminA, tMemberA]) {
      expectMissing(await call('patch', '/api/roles/guarded', A, token).send({ permissions: [] }), 'roles.manage');
    }
    expect((await getRoleModel(conn(A)).findOne({ name: 'guarded' })).permissions).toEqual(['users.read']);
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

  test("Tenant A's token is rejected on Tenant B's host for every session, user and role operation", async () => {
    const id = String(memberB._id);
    await getRoleModel(conn(B)).create({ name: 'b-role', permissions: ['users.read'] });
    const rolesOfB = async () => (await getRoleModel(conn(B)).find().sort({ name: 1 })).map((r) => r.toJSON());
    const rolesBefore = await rolesOfB();
    const attempts = [
      call('get', '/api/auth/me', B, tOwnerA),
      call('get', '/api/users', B, tOwnerA),
      call('get', `/api/users/${id}`, B, tOwnerA),
      call('post', '/api/users', B, tOwnerA).send({ name: 'X', email: 'x@b.test', password: PW }),
      call('patch', `/api/users/${id}`, B, tOwnerA).send({ name: 'Pwned' }),
      call('delete', `/api/users/${id}`, B, tOwnerA),
      call('get', '/api/roles', B, tOwnerA),
      call('post', '/api/roles', B, tOwnerA).send({ name: 'intruder', permissions: ['users.read'] }),
      call('patch', '/api/roles/b-role', B, tOwnerA).send({ permissions: [] }),
      call('delete', '/api/roles/b-role', B, tOwnerA),
    ];
    for (const res of await Promise.all(attempts)) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('TENANT_MISMATCH');
    }
    expect(await getUserModel(conn(B)).findById(id)).toMatchObject({ name: 'Member B' });
    expect(await rolesOfB()).toEqual(rolesBefore);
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

describe('password changes end existing sessions', () => {
  const me = (token) => call('get', '/api/auth/me', A, token);
  const sessionFor = async (email, password) => (await login(A, email, password)).body.data.token;
  const setPassword = (id, password, token = tOwnerA) => call('patch', `/api/users/${id}`, A, token).send({ password });

  test('tokens issued before a reset are refused; a new login works', async () => {
    const user = await seed(A, 'Session User', 'session@a.test', 'member');
    const old = await sessionFor('session@a.test', PW);
    const legacy = tokenFor(user, A); // issued before tokens carried a version
    expect((await me(old)).status).toBe(200);
    expect((await me(legacy)).status).toBe(200);

    const reset = await setPassword(user._id, NEW_PW);
    expect(reset.status).toBe(200);
    expect(JSON.stringify(reset.body)).not.toContain('tokenVersion');
    for (const token of [old, legacy]) {
      const res = await me(token);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('TOKEN_REVOKED');
    }

    const auth = await login(A, 'session@a.test', NEW_PW);
    expect(JSON.stringify(auth.body.data.user)).not.toContain('tokenVersion');
    expect((await me(auth.body.data.token)).status).toBe(200);

    // A second reset, back to the first password, must not bring any old token back.
    await setPassword(user._id, PW);
    for (const token of [old, legacy, auth.body.data.token]) expect((await me(token)).status).toBe(401);
  });

  test('other profile changes and other users keep their sessions', async () => {
    const user = await seed(A, 'Steady User', 'steady@a.test', 'member');
    const token = await sessionFor('steady@a.test', PW);
    expect((await call('patch', `/api/users/${user._id}`, A, tOwnerA).send({ name: 'Renamed' })).status).toBe(200);
    expect((await me(token)).status).toBe(200);
    expect((await me(tOwnerA)).status).toBe(200);
  });

  test('your own password cannot be changed here, so your session goes on (see changePassword.test.js)', async () => {
    const user = await seed(A, 'Second Admin', 'admin2@a.test', 'admin');
    const token = await sessionFor('admin2@a.test', PW);
    expect((await setPassword(user._id, NEW_PW, token)).status).toBe(403);
    expect((await me(token)).status).toBe(200);
    expect((await login(A, 'admin2@a.test', PW)).status).toBe(200);
  });

  test('clients cannot set the token version', async () => {
    const res = await call('patch', `/api/users/${memberA._id}`, A, tOwnerA).send({ tokenVersion: 0 });
    expect(res.status).toBe(400);
  });
});

describe('simultaneous requests', () => {
  const users = () => getUserModel(conn(A));
  const activeOwners = () => users().countDocuments({ role: 'owner', status: 'active' });
  let round = 0;
  const twoOwners = async () => {
    round += 1;
    await users().deleteMany({ role: 'owner' });
    const pair = [
      await seed(A, 'Owner One', `one${round}@a.test`, 'owner'),
      await seed(A, 'Owner Two', `two${round}@a.test`, 'owner'),
    ];
    return pair.map((u) => ({ id: String(u._id), token: tokenFor(u, A) }));
  };

  test.each([
    ['delete', (r) => r],
    ['demote', (r) => r.send({ role: 'member' })],
    ['deactivate', (r) => r.send({ status: 'inactive' })],
  ])('two owners who %s each other at once always leave one owner', async (action, body) => {
    const method = action === 'delete' ? 'delete' : 'patch';
    for (let i = 0; i < 5; i += 1) {
      const [one, two] = await twoOwners();
      const results = await Promise.all([
        body(call(method, `/api/users/${two.id}`, A, one.token)),
        body(call(method, `/api/users/${one.id}`, A, two.token)),
      ]);
      expect(await activeOwners()).toBe(1);
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    }
  });

  test.each([
    ['reset the password of', 'patch', { password: NEW_PW }],
    ['delete', 'delete', undefined],
  ])('an admin cannot %s a member who becomes an owner mid-request', async (_label, method, body) => {
    const target = await seed(A, 'Rising', `rising-${method}@a.test`, 'member');
    const User = users();
    const original = User.findById.bind(User);
    const spy = jest.spyOn(User, 'findById').mockImplementation((id, ...rest) => {
      const query = original(id, ...rest);
      if (String(id) !== String(target._id)) return query;
      return query.then(async (doc) => {
        await User.updateOne({ _id: target._id }, { $set: { role: 'owner' } });
        return doc; // what the request saw just before the promotion
      });
    });
    let res;
    try {
      res = await call(method, `/api/users/${target._id}`, A, tAdminA).send(body);
    } finally {
      spy.mockRestore();
    }
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('USER_CHANGED');
    const after = await User.findById(target._id).select('+passwordHash');
    expect(after.role).toBe('owner');
    expect(await verifyPassword(PW, after.passwordHash)).toBe(true);
  });
});

describe('users stored without a role or status', () => {
  // Not written by this app, but possible in imported data; read as an active member.
  const insertBare = async (email, fields = {}) => {
    const { insertedId } = await conn(A).db.collection('users').insertOne({ name: 'Bare', email, ...fields });
    return String(insertedId);
  };
  const url = (id) => `/api/users/${id}`;

  test.each([
    ['both missing', {}],
    ['role missing', { status: 'active' }],
    ['status missing', { role: 'member' }],
  ])('can still be edited and deleted (%s)', async (label, fields) => {
    const id = await insertBare(`bare-${label.replace(' ', '-')}@a.test`, fields);
    const edit = await call('patch', url(id), A, tAdminA).send({ name: 'Edited' });
    expect(edit.status).toBe(200);
    expect(edit.body.data).toMatchObject({ name: 'Edited', role: 'member', status: 'active' });
    expect((await call('delete', url(id), A, tAdminA)).status).toBe(200);
    expect(await getUserModel(conn(A)).findById(id)).toBeNull();
  });

  test('are still protected if promoted to owner mid-request', async () => {
    const id = await insertBare('bare-rising@a.test');
    const User = getUserModel(conn(A));
    const original = User.findById.bind(User);
    const spy = jest.spyOn(User, 'findById').mockImplementation((target, ...rest) => {
      const query = original(target, ...rest);
      if (String(target) !== id) return query;
      return query.then(async (doc) => {
        await User.updateOne({ _id: id }, { $set: { role: 'owner' } });
        return doc;
      });
    });
    let res;
    try {
      res = await call('delete', url(id), A, tAdminA);
    } finally {
      spy.mockRestore();
    }
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('USER_CHANGED');
    expect((await User.findById(id)).role).toBe('owner');
  });
});

describe('owner lock', () => {
  const locks = () => conn(A).db.collection(LOCK_COLLECTION);
  afterEach(() => locks().deleteMany({}));

  test('runs one holder at a time and releases afterwards, even on errors', async () => {
    let inside = 0;
    let most = 0;
    const work = () => withOwnerLock(conn(A), async () => {
      inside += 1;
      most = Math.max(most, inside);
      await new Promise((r) => setTimeout(r, 20));
      inside -= 1;
    });
    await Promise.all([work(), work(), work()]);
    expect(most).toBe(1);
    await expect(withOwnerLock(conn(A), async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(await locks().countDocuments()).toBe(0);
  });

  test('a held lock is refused after the wait; an expired one is taken over', async () => {
    await locks().insertOne({ _id: LOCK_ID, holder: 'other', expiresAt: new Date(Date.now() + 60000) });
    const work = jest.fn(async () => 'done');
    await expect(withOwnerLock(conn(A), work, { waitMs: 100 })).rejects.toMatchObject({ status: 409, code: 'OWNER_CHANGE_IN_PROGRESS' });
    expect(work).not.toHaveBeenCalled();
    expect((await locks().findOne({ _id: LOCK_ID })).holder).toBe('other');

    await locks().updateOne({ _id: LOCK_ID }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    await expect(withOwnerLock(conn(A), work, { waitMs: 100 })).resolves.toBe('done');
  });

  test('each tenant has its own lock', async () => {
    await locks().insertOne({ _id: LOCK_ID, holder: 'other', expiresAt: new Date(Date.now() + 60000) });
    await expect(withOwnerLock(conn(B), async () => 'done', { waitMs: 0 })).resolves.toBe('done');
  });
});
