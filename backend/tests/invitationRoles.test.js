'use strict';
/**
 * Roles that are offered in open invitations, and tenant isolation of the RBAC and invitation routes.
 * Runs only against the throwaway databases created by tests/helpers.js.
 */
process.env.RATE_LIMIT_INVITE_ACCEPT_MAX = '1000';

const { createHash } = require('crypto');
const request = require('supertest');
const { createApp } = require('../src/app');
const { getMasterConnection } = require('../src/db/masterConnection');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUserModel } = require('../src/models/user.model');
const { getRoleModel } = require('../src/models/role.model');
const { getInvitationModel } = require('../src/models/invitation.model');
const { signToken } = require('../src/utils/jwt');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const A = 'test-company-a';
const B = 'test-company-b';
const PW = 'StrongPassword123!';
const idOf = (email) => createHash('sha256').update(email).digest('hex');
const conn = (slug) => getTenantConnection({ slug, dbName: `tenant_${slug}` });
const owners = {};
const call = (method, path, slug = A, token = owners[slug]) => {
  const r = request(app)[method](`/api${path}`).set('X-Tenant-Slug', slug);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};
const createRole = (name, slug) => call('post', '/roles', slug).send({ name, permissions: ['users.read'] });
const deleteRole = async (name) => {
  const res = await call('delete', `/roles/${name}`);
  return [res.status, res.body.error?.code];
};
const invite = (email, role, slug) => call('post', '/invitations', slug).send({ email, role });

beforeAll(async () => {
  await setupTestDatabases();
  for (const slug of [A, B]) {
    const tenantId = (await call('get', '/tenant', slug, null)).body.data.id;
    const owner = await getUserModel(conn(slug)).create({ name: 'Owner', email: 'owner@x.test', role: 'owner' });
    owners[slug] = signToken({ sub: String(owner._id), tenantId, tenantSlug: slug, role: 'owner' });
  }
});
afterAll(teardownTestDatabases);

describe('deleting a role that is offered in an invitation', () => {
  test('is refused while the invitation is open, and works once it is revoked', async () => {
    await createRole('offered');
    await invite('x@a.test', 'offered');
    expect(await deleteRole('offered')).toEqual([409, 'ROLE_IN_USE']);
    expect((await call('get', '/roles/offered')).status).toBe(200);
    await call('delete', `/invitations/${idOf('x@a.test')}`);
    expect(await deleteRole('offered')).toEqual([200, undefined]);
  });

  test('works once the invitation has expired', async () => {
    await createRole('offered');
    await invite('x@a.test', 'offered');
    await conn(A).db.collection('invitations').updateOne({ _id: idOf('x@a.test') }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    expect(await deleteRole('offered')).toEqual([200, undefined]);
  });

  test("does not depend on other roles' or other companies' invitations", async () => {
    await createRole('offered');
    await createRole('offered', B);
    await invite('other@a.test', 'member');
    await invite('x@b.test', 'offered', B);
    expect(await deleteRole('offered')).toEqual([200, undefined]);
  });

  /** Starts `other` just before `Model[method]` really runs, and gives it time to get in between. */
  const interrupt = (Model, method, other) => {
    const original = Model[method];
    let reply;
    const spy = jest.spyOn(Model, method).mockImplementationOnce(async (...args) => {
      reply = other().then((res) => res);
      await new Promise((resolve) => { setTimeout(resolve, 200); });
      return original.apply(Model, args);
    });
    return async () => {
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockRestore();
      const res = await reply;
      return [res.status, res.body.error?.code];
    };
  };

  test('while the invitation is being saved: the delete waits and is refused', async () => {
    await createRole('brief');
    const deleted = interrupt(getInvitationModel(conn(A)), 'findOneAndUpdate', () => call('delete', '/roles/brief'));
    expect((await invite('first@a.test', 'brief')).status).toBe(201);
    expect(await deleted()).toEqual([409, 'ROLE_IN_USE']);
  });

  test('while someone is being invited to it: the invitation waits and is refused', async () => {
    await createRole('brief2');
    const invited = interrupt(getRoleModel(conn(A)), 'deleteOne', () => invite('second@a.test', 'brief2'));
    expect(await deleteRole('brief2')).toEqual([200, undefined]);
    expect(await invited()).toEqual([400, 'ROLE_NOT_FOUND']);
  });
});

describe('tenant isolation', () => {
  const snapshot = async (slug) => Object.fromEntries(await Promise.all(['users', 'roles', 'invitations'].map(
    async (name) => [name, await conn(slug).db.collection(name).find().sort({ _id: 1 }).toArray()]
  )));

  test("an owner of A gets nothing from B's routes and changes nothing there", async () => {
    await createRole('b-role', B);
    await invite('someone@b.test', 'b-role', B);
    const tokenOfA = (await invite('person@a.test', 'member')).body.data.token;
    const before = await snapshot(B);
    expect(before.invitations.length).toBeGreaterThan(0);

    const refused = [
      call('get', '/permissions', B, owners[A]),
      call('get', '/roles/b-role', B, owners[A]),
      call('get', '/invitations', B, owners[A]),
      call('post', '/invitations', B, owners[A]).send({ email: 'intruder@b.test' }),
      call('delete', `/invitations/${idOf('someone@b.test')}`, B, owners[A]),
    ];
    for (const res of await Promise.all(refused)) {
      expect([res.status, res.body.error.code]).toEqual([403, 'TENANT_MISMATCH']);
    }
    // Public, so a session does not matter here: A's invitation simply does not exist in B.
    const accepted = await call('post', '/invitations/accept', B, owners[A]).send({ token: tokenOfA, name: 'X', password: PW });
    expect([accepted.status, accepted.body.error.code]).toEqual([404, 'INVITATION_NOT_FOUND']);
    expect(await snapshot(B)).toEqual(before);
  });

  test('the whole life of an invitation leaves the master database untouched', async () => {
    const { db } = getMasterConnection();
    const master = async () => {
      const names = (await db.listCollections().toArray()).map((c) => c.name).sort();
      return Promise.all(names.map(async (name) => [name, await db.collection(name).find().sort({ _id: 1 }).toArray()]));
    };
    const before = await master();
    const { token } = (await invite('life@a.test', 'admin')).body.data;
    expect((await call('post', '/invitations/accept', A, null).send({ token, name: 'X', password: PW })).status).toBe(201);
    await invite('revoked@a.test', 'member');
    await call('delete', `/invitations/${idOf('revoked@a.test')}`);
    expect(await master()).toEqual(before);
  });
});
