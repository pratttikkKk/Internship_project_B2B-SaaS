'use strict';
const mongoose = require('mongoose');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getRoleModel, DEFAULT_ROLE_PERMISSIONS } = require('../src/models/role.model');
const { getUserModel } = require('../src/models/user.model');
const { createUser, updateUser } = require('../src/controllers/users.controller');
const { deleteRole } = require('../src/controllers/roles.controller');

const A = { slug: 'test-company-a', dbName: 'tenant_test-company-a' };
const B = { slug: 'test-company-b', dbName: 'tenant_test-company-b' };
const PASSWORD = 'Correct-Horse-Battery-9';
let connA;
let connB;

const actorWith = (permissions) => ({ id: new mongoose.Types.ObjectId().toString(), permissions });
const owner = () => actorWith(DEFAULT_ROLE_PERMISSIONS.owner);
const admin = () => actorWith(DEFAULT_ROLE_PERMISSIONS.admin);

// Calls a controller directly with a minimal request/response (no HTTP layer needed).
function call(fn, conn, actor, { body = {}, params = {} } = {}) {
  const req = { db: conn, user: actor, tenant: { subscription: {} }, body, params, query: {} };
  const res = {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
  return fn(req, res).then(() => res);
}

const newUser = (overrides) => ({ name: 'Ann Auditor', email: 'ann@a.test', password: PASSWORD, ...overrides });

beforeAll(async () => {
  await setupTestDatabases();
  connA = getTenantConnection(A);
  connB = getTenantConnection(B);
  await Promise.all([
    getUserModel(connA).init(), getRoleModel(connA).init(),
    getUserModel(connB).init(), getRoleModel(connB).init(),
  ]);
});
afterAll(teardownTestDatabases);
beforeEach(async () => {
  for (const c of [connA, connB]) {
    await getUserModel(c).deleteMany({});
    await getRoleModel(c).deleteMany({});
  }
  await getRoleModel(connA).create({ name: 'auditor', permissions: ['users.read', 'roles.read'] });
});

describe('assigning custom roles when creating a user', () => {
  test('a user can be created with a custom role', async () => {
    const res = await call(createUser, connA, owner(), { body: newUser({ role: 'auditor' }) });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.role).toBe('auditor');
    expect((await getUserModel(connA).findOne({ email: 'ann@a.test' })).role).toBe('auditor');
  });

  test('the role name is normalised (trim and lowercase)', async () => {
    const res = await call(createUser, connA, owner(), { body: newUser({ role: '  Auditor ' }) });
    expect(res.body.data.role).toBe('auditor');
  });

  test('a role that does not exist is rejected', async () => {
    await expect(call(createUser, connA, owner(), { body: newUser({ role: 'ghost' }) }))
      .rejects.toMatchObject({ status: 400, code: 'ROLE_NOT_FOUND' });
    expect(await getUserModel(connA).countDocuments()).toBe(0);
  });

  test('a role name of the wrong format is rejected by validation', async () => {
    await expect(call(createUser, connA, owner(), { body: newUser({ role: 'x' }) }))
      .rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
  });

  test('a custom role of tenant A cannot be used in tenant B', async () => {
    await expect(call(createUser, connB, owner(), { body: newUser({ role: 'auditor' }) }))
      .rejects.toMatchObject({ code: 'ROLE_NOT_FOUND' });
  });

  test('built-in roles can still be assigned', async () => {
    const res = await call(createUser, connA, owner(), { body: newUser({ role: 'admin' }) });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.role).toBe('admin');
  });

  test('an actor cannot assign a role with permissions they do not have', async () => {
    await getRoleModel(connA).create({ name: 'power', permissions: ['roles.manage'] });
    await expect(call(createUser, connA, admin(), { body: newUser({ role: 'power' }) }))
      .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });
});

describe('assigning custom roles to existing users', () => {
  let target;
  beforeEach(async () => {
    target = await getUserModel(connA).create({
      name: 'Tom', email: 'tom@a.test', role: 'member', passwordHash: 'scrypt$x',
    });
  });

  test('a member can be changed to a custom role', async () => {
    const res = await call(updateUser, connA, owner(), {
      params: { id: String(target._id) }, body: { role: 'auditor' },
    });
    expect(res.body.data.role).toBe('auditor');
  });

  test('changing to an unknown role is rejected and the user is unchanged', async () => {
    await expect(call(updateUser, connA, owner(), {
      params: { id: String(target._id) }, body: { role: 'ghost' },
    })).rejects.toMatchObject({ code: 'ROLE_NOT_FOUND' });
    expect((await getUserModel(connA).findById(target._id)).role).toBe('member');
  });
});

describe('deleting a custom role', () => {
  test('a role that is assigned to a user cannot be deleted', async () => {
    await getUserModel(connA).create({ name: 'Ann', email: 'ann2@a.test', role: 'auditor', passwordHash: 'scrypt$x' });
    await expect(call(deleteRole, connA, owner(), { params: { name: 'auditor' } }))
      .rejects.toMatchObject({ status: 409, code: 'ROLE_IN_USE' });
  });

  test('once nobody holds it, the role can be deleted', async () => {
    const res = await call(deleteRole, connA, owner(), { params: { name: 'auditor' } });
    expect(res.body.data).toEqual({ name: 'auditor' });
    expect(await getRoleModel(connA).countDocuments({ name: 'auditor' })).toBe(0);
  });
});