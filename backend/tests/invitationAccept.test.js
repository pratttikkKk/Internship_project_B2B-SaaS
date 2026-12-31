'use strict';
/**
 * POST /api/invitations/accept: the only public route that creates a user in an existing workspace.
 * Runs only against the throwaway databases created by tests/helpers.js.
 */
process.env.RATE_LIMIT_INVITE_ACCEPT_MAX = '1000';
// The real hashing, with its calls counted.
jest.mock('../src/utils/password', () => {
  const actual = jest.requireActual('../src/utils/password');
  return { ...actual, hashPassword: jest.fn(actual.hashPassword) };
});

const { createHash } = require('crypto');
const request = require('supertest');
const { createApp } = require('../src/app');
const { getMasterConnection } = require('../src/db/masterConnection');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUserModel } = require('../src/models/user.model');
const { getRoleModel, DEFAULT_ROLE_PERMISSIONS } = require('../src/models/role.model');
const { getInvitationModel } = require('../src/models/invitation.model');
const { withRoleLock, withUserLimitLock, LOCK_COLLECTION } = require('../src/services/ownerLock');
const { hashPassword } = require('../src/utils/password');
const { signToken } = require('../src/utils/jwt');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const A = 'test-company-a';
const B = 'test-company-b';
const PW = 'StrongPassword123!';
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const conn = (slug) => getTenantConnection({ slug, dbName: `tenant_${slug}` });
const User = (slug = A) => getUserModel(conn(slug));
const Role = (slug = A) => getRoleModel(conn(slug));
const stored = (slug = A) => conn(slug).db.collection('invitations');
const call = (method, path, token, slug = A) => {
  const r = request(app)[method](path).set('X-Tenant-Slug', slug);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};
const accept = (token, extra, slug = A) => call('post', '/api/invitations/accept', null, slug).send({ token, name: 'New Person', password: PW, ...extra });
const outcome = (res) => [res.status, res.body.error?.code];
const setMaxUsers = (maxUsers) => getMasterConnection().db.collection('tenants').updateOne({ slug: A }, { $set: { 'subscription.maxUsers': maxUsers } });

let tenantId;
let inviter; // a new one for every test, because tests change or remove them
let session;
const signIn = (user) => signToken({ sub: String(user._id), tenantId, tenantSlug: A, role: user.role });
/** Invites through the API and returns the plain token. */
async function invite(email, role = 'member', as = session) {
  const res = await call('post', '/api/invitations', as).send({ email, role });
  if (res.status !== 201) throw new Error(`could not invite: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
}

beforeAll(async () => {
  await setupTestDatabases();
  tenantId = (await call('get', '/api/tenant')).body.data.id;
  await User().init();
});
afterAll(teardownTestDatabases);
beforeEach(async () => {
  for (const c of [stored(), User(), Role()]) await c.deleteMany({});
  await User().create({ name: 'Owner', email: 'owner@a.test', role: 'owner' });
  inviter = await User().create({ name: 'Admin', email: 'admin@a.test', role: 'admin' });
  session = signIn(inviter);
});

describe('accepting', () => {
  test('creates a user who can log in with exactly the invited role', async () => {
    await Role().create({ name: 'auditor', permissions: ['users.read', 'roles.read'] });
    for (const [role, permissions] of [['admin', DEFAULT_ROLE_PERMISSIONS.admin], ['member', ['users.read']], ['auditor', ['users.read', 'roles.read']]]) {
      const email = `new-${role}@a.test`;
      const res = await accept(await invite(email, role), { name: '  New Person ' });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ name: 'New Person', email, role, status: 'active' });
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|scrypt|token/i);
      const login = await call('post', '/api/auth/login').send({ email, password: PW });
      expect(login.status).toBe(200);
      const me = await call('get', '/api/auth/me', login.body.data.token);
      expect([me.body.data.role, me.body.data.permissions]).toEqual([role, permissions]);
    }
    expect(await stored().countDocuments()).toBe(0);
  });

  test.each([
    ['a role', { role: 'owner' }, 'role'],
    ['another email', { email: 'other@a.test' }, 'email'],
    ['a status', { status: 'active' }, 'status'],
    ['a tenant', { tenantId: 'b' }, 'tenantId'],
    ['a weak password', { password: 'short' }, 'password'],
    ['an empty name', { name: ' ' }, 'name'],
    ['a too long name', { name: 'x'.repeat(101) }, 'name'],
    ['an operator as token', { token: { $ne: null } }, 'token'],
    ['a malformed token', { token: 'abc' }, 'token'],
  ])('%s in the body is refused and the invitation stays', async (_name, extra, field) => {
    const token = await invite('new@a.test');
    const res = await accept(token, extra);
    expect(outcome(res)).toEqual([400, 'VALIDATION_ERROR']);
    expect(res.body.error.details.map((d) => d.field)).toEqual([field]);
    expect(await User().exists({ email: 'new@a.test' })).toBeNull();
    expect((await accept(token)).status).toBe(201);
  });

  test('a token works once', async () => {
    const token = await invite('new@a.test');
    expect((await accept(token)).status).toBe(201);
    expect(outcome(await accept(token))).toEqual([404, 'INVITATION_NOT_FOUND']);
  });

  test('simultaneous uses of one token create exactly one user', async () => {
    const token = await invite('new@a.test');
    const all = await Promise.all(Array.from({ length: 5 }, () => accept(token)));
    expect(all.map((r) => r.status).sort()).toEqual([201, 404, 404, 404, 404]);
    expect(await User().countDocuments({ email: 'new@a.test' })).toBe(1);
  });
});

describe('tokens that do not work', () => {
  test("unknown, used, revoked and another company's tokens get the same answer", async () => {
    const used = await invite('used@a.test');
    await accept(used);
    const revoked = await invite('revoked@a.test');
    expect((await call('delete', `/api/invitations/${sha256('revoked@a.test')}`, session)).status).toBe(200);
    const ofA = await invite('only-a@a.test');
    const replies = [await accept('x'.repeat(43)), await accept(used), await accept(revoked), await accept(ofA, {}, B)];
    for (const res of replies) expect([res.status, res.body]).toEqual([404, replies[0].body]);
    expect(replies[0].body.error.code).toBe('INVITATION_NOT_FOUND');
    expect(await User(B).countDocuments()).toBe(0);
    expect((await accept(ofA)).status).toBe(201);
  });

  test('an expired invitation is refused', async () => {
    const token = await invite('new@a.test');
    await stored().updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1) } });
    expect(outcome(await accept(token))).toEqual([410, 'INVITATION_EXPIRED']);
    expect(await User().exists({ email: 'new@a.test' })).toBeNull();
  });

  test('a token that was replaced by a newer invitation is refused', async () => {
    const old = await invite('new@a.test');
    await stored().updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1) } });
    const fresh = await invite('new@a.test', 'admin');
    expect(outcome(await accept(old))).toEqual([404, 'INVITATION_NOT_FOUND']);
    expect((await accept(fresh)).body.data.role).toBe('admin');
  });

  test('the password is hashed only once the token is known to be good', async () => {
    const token = await invite('new@a.test');
    const expired = await invite('late@a.test');
    await stored().updateOne({ _id: sha256('late@a.test') }, { $set: { expiresAt: new Date(0) } });
    hashPassword.mockClear();
    await accept('x'.repeat(43));
    await accept(expired);
    expect(hashPassword).not.toHaveBeenCalled();
    expect((await accept(token)).status).toBe(201);
    expect(hashPassword).toHaveBeenCalledTimes(1);
  });

  test('accepting and revoking at the same time: only one of them happens', async () => {
    const seen = new Set();
    for (let i = 0; i < 12; i += 1) {
      const email = `race${i}@a.test`;
      const token = await invite(email);
      // The password hash takes a while, so revoking later lets both orders occur.
      const revokeLater = new Promise((resolve) => { setTimeout(resolve, i * 8); })
        .then(() => call('delete', `/api/invitations/${sha256(email)}`, session));
      const [accepted, revoked] = await Promise.all([accept(token), revokeLater]);
      expect([[201, 404], [404, 200]]).toContainEqual([accepted.status, revoked.status]);
      expect(Boolean(await User().exists({ email }))).toBe(accepted.status === 201);
      seen.add(accepted.status);
    }
    expect(await stored().countDocuments()).toBe(0);
    expect(seen.has(404)).toBe(true);
  });
});

describe('changes between checking the token and using it', () => {
  const past = () => new Date(Date.now() - 1);
  test.each([
    ['revoked', () => stored().deleteMany({})],
    ['expired', () => stored().updateMany({}, { $set: { expiresAt: past() } })],
    ['replaced by a newer one', () => stored().updateMany({}, { $set: { tokenHash: sha256('newer') } })],
    ['given another role', () => stored().updateMany({}, { $set: { role: 'owner' } })],
  ])('an invitation that was %s in the last moment creates nobody', async (_name, change) => {
    const token = await invite('new@a.test');
    const Invitation = getInvitationModel(conn(A));
    const original = Invitation.findOneAndDelete;
    const spy = jest.spyOn(Invitation, 'findOneAndDelete').mockImplementationOnce((...args) => ({
      select: (fields) => ({
        lean: async () => {
          await change();
          return original.apply(Invitation, args).select(fields).lean();
        },
      }),
    }));
    const res = await accept(token);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    expect(outcome(res)).toEqual([404, 'INVITATION_NOT_FOUND']);
    expect(await User().exists({ email: 'new@a.test' })).toBeNull();
  });
});

describe('an account with the invited email', () => {
  let person;
  let token;
  beforeEach(async () => {
    token = await invite('new@a.test', 'admin');
    await invite('someone.else@a.test');
    person = await User().create({ name: 'Added directly', email: 'new@a.test', role: 'member' });
  });
  const ended = async () => {
    expect(outcome(await accept(token))).toEqual([404, 'INVITATION_NOT_FOUND']);
    expect(await User().exists({ email: 'new@a.test' })).toBeNull();
    expect((await stored().find().toArray()).map((i) => i.email)).toEqual(['someone.else@a.test']);
  };

  test('takes the old invitation with it when it is deleted', async () => {
    expect((await call('delete', `/api/users/${person._id}`, session)).status).toBe(200);
    await ended();
  });

  test('takes the old invitation with it when its email changes', async () => {
    const res = await call('patch', `/api/users/${person._id}`, session).send({ email: 'moved@a.test' });
    expect(res.status).toBe(200);
    await ended();
  });

  test('keeps the invitation when only other fields change', async () => {
    await call('patch', `/api/users/${person._id}`, session).send({ name: 'Renamed', email: 'new@a.test' });
    expect(await stored().countDocuments()).toBe(2);
  });
});

describe('the inviter is checked again', () => {
  const refused = async (token) => {
    expect(outcome(await accept(token))).toEqual([410, 'INVITATION_INVALID']);
    expect(await User().exists({ email: 'new@a.test' })).toBeNull();
  };

  test.each([
    ['deleted', () => User().deleteOne({ _id: inviter._id })],
    ['deactivated', () => User().updateOne({ _id: inviter._id }, { $set: { status: 'inactive' } })],
    ['demoted to member', () => User().updateOne({ _id: inviter._id }, { $set: { role: 'member' } })],
  ])('refused when the inviter was %s', async (_name, change) => {
    const token = await invite('new@a.test');
    await change();
    await refused(token);
  });

  /** Accepts while `withLock` is held, and runs `meanwhile` once the request is waiting for it. */
  const acceptWhileLocked = async (withLock, token, meanwhile) => {
    const loadsInviter = jest.spyOn(User(), 'findById');
    let reply;
    await withLock(conn(A), async () => {
      reply = accept(token).then((res) => res);
      while (!loadsInviter.mock.calls.length) await new Promise((resolve) => { setTimeout(resolve, 5); });
      await new Promise((resolve) => { setTimeout(resolve, 150); });
      await meanwhile();
    });
    loadsInviter.mockRestore();
    return outcome(await reply);
  };

  test.each([
    ['deleted', () => User().deleteOne({ _id: inviter._id })],
    ['deactivated', () => User().updateOne({ _id: inviter._id }, { $set: { status: 'inactive' } })],
    ['demoted', () => User().updateOne({ _id: inviter._id }, { $set: { role: 'member' } })],
  ])('refused when the inviter is %s while the request waits for another one', async (_name, change) => {
    const token = await invite('new@a.test', 'admin');
    expect(await acceptWhileLocked(withUserLimitLock, token, change)).toEqual([410, 'INVITATION_INVALID']);
    expect(await User().exists({ email: 'new@a.test' })).toBeNull();
  });

  test('a custom role waits for role changes, without blocking new users meanwhile', async () => {
    await Role().create({ name: 'helper', permissions: ['users.read'] });
    const token = await invite('new@a.test', 'helper');
    const reply = await acceptWhileLocked(withRoleLock, token, async () => {
      expect(await conn(A).db.collection(LOCK_COLLECTION).distinct('_id')).toEqual(['role-assignments']);
      expect(await User().exists({ email: 'new@a.test' })).toBeNull();
    });
    expect(reply).toEqual([201, undefined]);
  });

  test('refused when the inviter may still create users, but no longer give this role', async () => {
    const owner = signIn(await User().findOne({ role: 'owner' }));
    const token = await invite('new@a.test', 'owner', owner);
    await User().updateOne({ role: 'owner' }, { $set: { role: 'admin' } });
    await refused(token);
  });

  test('refused when the inviter has every permission of the role except users.create', async () => {
    await Role().create({ name: 'recruiter', permissions: ['users.read', 'users.create'] });
    const recruiter = await User().create({ name: 'R', email: 'r@a.test', role: 'recruiter' });
    const token = await invite('new@a.test', 'member', signIn(recruiter));
    await Role().updateOne({ name: 'recruiter' }, { $set: { permissions: ['users.read'] } });
    await refused(token);
  });

  test('refused when the offered role became stronger than the inviter', async () => {
    await Role().create({ name: 'helper', permissions: ['users.read'] });
    const token = await invite('new@a.test', 'helper');
    await Role().updateOne({ name: 'helper' }, { $set: { permissions: ['roles.manage'] } });
    await refused(token);
  });

  test('refused when the offered role no longer exists', async () => {
    await Role().create({ name: 'helper', permissions: ['users.read'] });
    const token = await invite('new@a.test', 'helper');
    await Role().deleteOne({ name: 'helper' });
    await refused(token);
  });
});

describe('when the user cannot be created', () => {
  afterEach(() => setMaxUsers(100));

  test('the last free place goes to one person, and the other invitation still exists', async () => {
    const tokensOf = [await invite('one@a.test'), await invite('two@a.test')];
    await setMaxUsers((await User().countDocuments()) + 1);
    const all = await Promise.all(tokensOf.map((t) => accept(t)));
    expect(all.map((r) => r.body.error?.code || r.status).sort()).toEqual([201, 'USER_LIMIT_REACHED']);
    expect(await User().countDocuments({ email: { $in: ['one@a.test', 'two@a.test'] } })).toBe(1);
    expect(await stored().countDocuments()).toBe(1);
    await setMaxUsers(100);
    expect((await accept(tokensOf[all.findIndex((r) => r.status !== 201)])).status).toBe(201);
  });

  test('the invitation is put back unchanged, and a retry works', async () => {
    const token = await invite('new@a.test');
    const before = await stored().findOne({});
    const spy = jest.spyOn(User(), 'create').mockRejectedValueOnce(new Error('disk full'));
    expect(outcome(await accept(token))).toEqual([500, 'INTERNAL_ERROR']);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    expect(await stored().findOne({})).toEqual(before);
    expect((await accept(token)).status).toBe(201);
  });

  test('an email that got an account in the meantime is a duplicate, and uses up the invitation', async () => {
    const token = await invite('new@a.test');
    await User().create({ name: 'Added directly', email: 'new@a.test', role: 'member' });
    expect(outcome(await accept(token))).toEqual([409, 'DUPLICATE']);
    expect((await User().findOne({ email: 'new@a.test' })).name).toBe('Added directly');
    expect(await stored().countDocuments()).toBe(0);
  });
});
