'use strict';
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const {
  getRoleModel, getRolePermissions, ensureDefaultRoles,
  ALL_PERMISSIONS, OWNER_ONLY_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS,
} = require('../src/models/role.model');
const { getEffectivePermissions } = require('../src/services/permissionEngine');

const A = { slug: 'test-company-a', dbName: 'tenant_test-company-a' };
const B = { slug: 'test-company-b', dbName: 'tenant_test-company-b' };
let RoleA;
let RoleB;

beforeAll(async () => {
  await setupTestDatabases();
  RoleA = getRoleModel(getTenantConnection(A));
  RoleB = getRoleModel(getTenantConnection(B));
  await RoleA.init();
  await RoleB.init();
});
afterAll(teardownTestDatabases);
beforeEach(async () => {
  await RoleA.deleteMany({});
  await RoleB.deleteMany({});
});

describe('role schema', () => {
  test('name is trimmed and lowercased', async () => {
    const r = await RoleA.create({ name: '  Auditor ', permissions: ['users.read'] });
    expect(r.name).toBe('auditor');
  });

  test('permissions default to empty and isSystem to false', async () => {
    const r = await RoleA.create({ name: 'empty-role' });
    expect(r.permissions).toEqual([]);
    expect(r.isSystem).toBe(false);
  });

  test('unknown permission is rejected', async () => {
    await expect(RoleA.create({ name: 'bad', permissions: ['users.fly'] })).rejects.toThrow(/Invalid permission/);
  });

  test('too short name is rejected', async () => {
    await expect(RoleA.create({ name: 'a' })).rejects.toThrow();
  });

  test('duplicate name is rejected by the unique index', async () => {
    await RoleA.create({ name: 'auditor' });
    await expect(RoleA.create({ name: 'auditor' })).rejects.toMatchObject({ code: 11000 });
  });

  test('unknown fields are rejected (strict mode)', async () => {
    await expect(RoleA.create({ name: 'colorful', color: 'red' })).rejects.toThrow();
  });
});

describe('default roles', () => {
  test('ensureDefaultRoles creates owner, admin and member as system roles', async () => {
    await ensureDefaultRoles(RoleA);
    const roles = await RoleA.find().sort({ name: 1 }).lean();
    expect(roles.map((r) => r.name)).toEqual(['admin', 'member', 'owner']);
    roles.forEach((r) => {
      expect(r.isSystem).toBe(true);
      expect(r.permissions).toEqual(DEFAULT_ROLE_PERMISSIONS[r.name]);
    });
  });

  test('running it twice does not create duplicates', async () => {
    await ensureDefaultRoles(RoleA);
    await ensureDefaultRoles(RoleA);
    expect(await RoleA.countDocuments()).toBe(3);
  });

  test('an existing role document is never overwritten', async () => {
    await RoleA.create({ name: 'admin', permissions: ['users.read'], isSystem: true });
    await ensureDefaultRoles(RoleA);
    expect((await RoleA.findOne({ name: 'admin' })).permissions).toEqual(['users.read']);
    expect(await RoleA.countDocuments()).toBe(3);
  });

  test('roles are created only in the tenant they were requested for', async () => {
    await ensureDefaultRoles(RoleA);
    expect(await RoleB.countDocuments()).toBe(0);
  });

  test('default permissions are all valid and owner-only ones stay with the owner', () => {
    Object.entries(DEFAULT_ROLE_PERMISSIONS).forEach(([name, perms]) => {
      perms.forEach((p) => expect(ALL_PERMISSIONS).toContain(p));
      if (name !== 'owner') {
        expect(perms.some((p) => OWNER_ONLY_PERMISSIONS.includes(p))).toBe(false);
      }
    });
  });

  test('roles are nested: member is within admin, admin is within owner', () => {
    const { member, admin, owner } = DEFAULT_ROLE_PERMISSIONS;
    member.forEach((p) => expect(admin).toContain(p));
    admin.forEach((p) => expect(owner).toContain(p));
  });
});

describe('permission lookup', () => {
  test('a stored custom role returns its own permissions', async () => {
    await RoleA.create({ name: 'auditor', permissions: ['users.read', 'roles.read'] });
    expect(await getRolePermissions(RoleA, 'auditor')).toEqual(['users.read', 'roles.read']);
  });

  test('a stored document wins over the built-in default', async () => {
    await RoleA.create({ name: 'member', permissions: ['users.read', 'roles.read'], isSystem: true });
    expect(await getRolePermissions(RoleA, 'member')).toEqual(['users.read', 'roles.read']);
  });

  test('a built-in role without a stored document falls back to the defaults', async () => {
    expect(await getRolePermissions(RoleA, 'admin')).toEqual(DEFAULT_ROLE_PERMISSIONS.admin);
  });

  test('an unknown role has no permissions', async () => {
    expect(await getRolePermissions(RoleA, 'ghost')).toEqual([]);
  });

  test('the result is a copy, so callers cannot change the defaults', async () => {
    const p = await getRolePermissions(RoleA, 'admin');
    p.push('roles.manage');
    expect(await getRolePermissions(RoleA, 'admin')).toEqual(DEFAULT_ROLE_PERMISSIONS.admin);
  });

  test('a custom role in tenant A does not exist in tenant B', async () => {
    await RoleA.create({ name: 'auditor', permissions: ['users.read'] });
    expect(await getRolePermissions(RoleB, 'auditor')).toEqual([]);
  });

  test('getEffectivePermissions works from a tenant connection', async () => {
    await RoleA.create({ name: 'auditor', permissions: ['users.read'] });
    expect(await getEffectivePermissions(getTenantConnection(A), 'auditor')).toEqual(['users.read']);
  });
});