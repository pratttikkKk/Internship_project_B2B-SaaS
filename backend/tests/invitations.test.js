'use strict';
/**
 * Creating, listing and revoking invitations. Accepting them: invitationAccept.test.js.
 * Runs only against the throwaway databases created by tests/helpers.js.
 */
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
const HOUR = 60 * 60 * 1000;
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const conn = (slug) => getTenantConnection({ slug, dbName: `tenant_${slug}` });
const stored = (slug = A) => conn(slug).db.collection('invitations');
const call = (method, path, token, slug = A) => request(app)[method](path)
  .set('X-Tenant-Slug', slug).set('Authorization', `Bearer ${token}`);
const invite = (token, body, slug) => call('post', '/api/invitations', token, slug).send(body);
const revoke = (token, id, slug) => call('delete', `/api/invitations/${id}`, token, slug);
const expire = (email) => stored().updateOne({ _id: sha256(email) }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
const outcome = (res) => [res.status, res.body.error?.code];

const tokens = {};
const users = {};
beforeAll(async () => {
  await setupTestDatabases();
  for (const slug of [A, B]) {
    const tenantId = (await request(app).get('/api/tenant').set('X-Tenant-Slug', slug)).body.data.id;
    tokens[slug] = {};
    for (const role of ['owner', 'admin', 'member']) {
      const user = await getUserModel(conn(slug)).create({ name: 'U', email: `${role}@x.test`, role });
      if (slug === A) users[role] = user;
      tokens[slug][role] = signToken({ sub: String(user._id), tenantId, tenantSlug: slug, role });
    }
  }
});
afterAll(teardownTestDatabases);
beforeEach(async () => {
  for (const slug of [A, B]) {
    await stored(slug).deleteMany({});
    await getRoleModel(conn(slug)).deleteMany({});
  }
});

describe('creating an invitation', () => {
  test('returns the token once and stores only its hash', async () => {
    const before = Date.now();
    const res = await invite(tokens[A].owner, { email: '  New.Person@A.test ' });
    expect(res.status).toBe(201);
    const { invitation, token } = res.body.data;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(invitation).toMatchObject({ id: sha256('new.person@a.test'), email: 'new.person@a.test', role: 'member', invitedBy: String(users.owner._id) });
    expect(Date.parse(invitation.expiresAt) - before).toBeGreaterThan(71.9 * HOUR);
    expect(Date.parse(invitation.expiresAt) - before).toBeLessThan(72.1 * HOUR);

    const doc = await stored().findOne({ _id: invitation.id });
    expect(doc.tokenHash).toBe(sha256(token));
    expect(JSON.stringify(doc)).not.toContain(token);
    const list = await call('get', '/api/invitations', tokens[A].owner);
    const removed = await revoke(tokens[A].owner, invitation.id);
    for (const { body } of [res, list, removed]) expect(JSON.stringify(body)).not.toMatch(new RegExp(`tokenHash|${doc.tokenHash}`));
    for (const { body } of [list, removed]) expect(JSON.stringify(body)).not.toContain(token);
  });

  test('any role the inviter may give can be offered', async () => {
    await getRoleModel(conn(A)).create({ name: 'auditor', permissions: ['users.read', 'roles.read'] });
    for (const role of ['owner', 'admin', 'member', ' Auditor ']) {
      const res = await invite(tokens[A].owner, { email: `${role.trim()}-invite@a.test`, role });
      expect([res.status, res.body.data.invitation.role]).toEqual([201, role.trim().toLowerCase()]);
    }
  });

  test('nobody can offer a role stronger than their own', async () => {
    await getRoleModel(conn(A)).create({ name: 'role-boss', permissions: ['roles.manage'] });
    for (const role of ['owner', 'role-boss']) {
      expect(outcome(await invite(tokens[A].admin, { email: 'up@a.test', role }))).toEqual([403, 'FORBIDDEN']);
    }
    expect(outcome(await invite(tokens[A].member, { email: 'up@a.test' }))).toEqual([403, 'FORBIDDEN']);
    expect((await invite(tokens[A].admin, { email: 'ok@a.test', role: 'admin' })).status).toBe(201);
    expect(await stored().countDocuments()).toBe(1);
  });

  test("an unknown role or another company's role is refused", async () => {
    await getRoleModel(conn(B)).create({ name: 'b-only', permissions: ['users.read'] });
    for (const role of ['ghost', 'b-only', 'constructor']) {
      expect(outcome(await invite(tokens[A].owner, { email: 'x@a.test', role }))).toEqual([400, 'ROLE_NOT_FOUND']);
    }
    expect(await stored().countDocuments()).toBe(0);
  });

  test('someone who already has an account cannot be invited', async () => {
    expect(outcome(await invite(tokens[A].owner, { email: 'MEMBER@x.test' }))).toEqual([409, 'DUPLICATE']);
  });

  test('a full workspace cannot invite', async () => {
    const setMax = (maxUsers) => getMasterConnection().db.collection('tenants').updateOne({ slug: A }, { $set: { 'subscription.maxUsers': maxUsers } });
    await setMax(3);
    try {
      expect(outcome(await invite(tokens[A].owner, { email: 'x@a.test' }))).toEqual([403, 'USER_LIMIT_REACHED']);
    } finally {
      await setMax(100);
    }
  });

  test('an open invitation blocks a second one, and stays as it was', async () => {
    await invite(tokens[A].owner, { email: 'x@a.test' });
    const before = await stored().findOne({});
    expect(outcome(await invite(tokens[A].owner, { email: 'X@a.test', role: 'admin' }))).toEqual([409, 'INVITATION_EXISTS']);
    expect(await stored().find().toArray()).toEqual([before]);
  });

  test('an expired invitation is replaced', async () => {
    const first = (await invite(tokens[A].owner, { email: 'x@a.test' })).body.data;
    await expire('x@a.test');
    const second = await invite(tokens[A].admin, { email: 'x@a.test', role: 'admin' });
    expect(second.status).toBe(201);
    expect(second.body.data.token).not.toBe(first.token);
    const docs = await stored().find().toArray();
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ role: 'admin', tokenHash: sha256(second.body.data.token), invitedBy: String(users.admin._id) });
    expect(docs[0].expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  test('simultaneous invitations for one email: exactly one is created', async () => {
    const all = await Promise.all(Array.from({ length: 5 }, () => invite(tokens[A].owner, { email: 'race@a.test' })));
    expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    const winner = all.find((r) => r.status === 201).body.data;
    expect((await stored().find().toArray()).map((d) => d.tokenHash)).toEqual([sha256(winner.token)]);
  });

  test.each([
    ['no email', {}, 'email'],
    ['a malformed email', { email: 'nope' }, 'email'],
    ['an operator as email', { email: { $ne: null } }, 'email'],
    ['an operator as role', { email: 'x@a.test', role: { $ne: null } }, 'role'],
    ['a too short role', { email: 'x@a.test', role: 'x' }, 'role'],
    ['a chosen token', { email: 'x@a.test', tokenHash: 'x' }, 'tokenHash'],
    ['a chosen expiry', { email: 'x@a.test', expiresAt: '2099-01-01' }, 'expiresAt'],
    ['a tenant', { email: 'x@a.test', tenantId: 'b' }, 'tenantId'],
  ])('%s is refused', async (_name, body, field) => {
    const res = await invite(tokens[A].owner, body);
    expect(outcome(res)).toEqual([400, 'VALIDATION_ERROR']);
    expect(res.body.error.details.map((d) => d.field)).toEqual([field]);
    expect(await stored().countDocuments()).toBe(0);
  });

  test('a body that is not an object is refused', async () => {
    expect((await invite(tokens[A].owner, ['x@a.test'])).status).toBe(400);
  });
});

describe('listing and revoking', () => {
  test('the list says which invitations have expired', async () => {
    await invite(tokens[A].owner, { email: 'old@a.test' });
    await expire('old@a.test');
    await invite(tokens[A].owner, { email: 'open@a.test' });
    const res = await call('get', '/api/invitations', tokens[A].admin);
    expect(res.status).toBe(200);
    expect(res.body.data.map((i) => [i.email, i.expired])).toEqual([['open@a.test', false], ['old@a.test', true]]);
    expect((await call('get', '/api/invitations', tokens[A].member)).status).toBe(403);
  });

  test('a revoked invitation is gone', async () => {
    const { id } = (await invite(tokens[A].owner, { email: 'x@a.test' })).body.data.invitation;
    expect(outcome(await revoke(tokens[A].member, id))).toEqual([403, 'FORBIDDEN']);
    const res = await revoke(tokens[A].admin, id);
    expect([res.status, res.body.data]).toEqual([200, { id }]);
    expect(await stored().countDocuments()).toBe(0);
    expect(outcome(await revoke(tokens[A].admin, id))).toEqual([404, 'INVITATION_NOT_FOUND']);
  });

  test("an admin cannot revoke an owner's invitation", async () => {
    const { id } = (await invite(tokens[A].owner, { email: 'x@a.test', role: 'owner' })).body.data.invitation;
    expect(outcome(await revoke(tokens[A].admin, id))).toEqual([403, 'FORBIDDEN']);
    expect(await stored().countDocuments()).toBe(1);
    expect((await revoke(tokens[A].owner, id)).status).toBe(200);
  });

  test('an invitation replaced after the check is not revoked under the old check', async () => {
    const { id } = (await invite(tokens[A].owner, { email: 'x@a.test' })).body.data.invitation;
    const Invitation = getInvitationModel(conn(A));
    const original = Invitation.deleteOne;
    const spy = jest.spyOn(Invitation, 'deleteOne').mockImplementationOnce(async function late(...args) {
      await stored().updateOne({ _id: id }, { $set: { role: 'owner', tokenHash: sha256('another') } });
      return original.apply(Invitation, args);
    });
    expect(outcome(await revoke(tokens[A].admin, id))).toEqual([404, 'INVITATION_NOT_FOUND']);
    spy.mockRestore();
    expect(await stored().countDocuments()).toBe(1);
  });

  test.each(['x', '64b000000000000000000001', 'A'.repeat(64), 'g'.repeat(64), 'a'.repeat(65)])('malformed id %s is refused', async (id) => {
    expect(outcome(await revoke(tokens[A].owner, id))).toEqual([400, 'INVALID_ID']);
  });

  test("another company's invitations can be neither seen nor revoked", async () => {
    const { id } = (await invite(tokens[B].owner, { email: 'x@b.test' }, B)).body.data.invitation;
    expect((await call('get', '/api/invitations', tokens[A].owner)).body.data).toEqual([]);
    expect(outcome(await revoke(tokens[A].owner, id))).toEqual([404, 'INVITATION_NOT_FOUND']);
    expect(await stored(B).countDocuments()).toBe(1);
  });
});

describe('INVITATION_TTL_HOURS', () => {
  const ttlWith = (value) => {
    const saved = process.env;
    process.env = { ...saved, INVITATION_TTL_HOURS: value };
    try {
      let ttl;
      jest.isolateModules(() => { ttl = require('../src/config/env').invitationTtlHours; });
      return ttl;
    } finally {
      process.env = saved;
    }
  };
  test.each([['', 72], ['1', 1], ['720', 720]])('%p gives %i', (value, expected) => expect(ttlWith(value)).toBe(expected));
  test.each(['0', '721', '1.5', '-1', 'soon'])('%p stops the server', (value) => {
    expect(() => ttlWith(value)).toThrow(/INVITATION_TTL_HOURS/);
  });
});
