'use strict';
const request = require('supertest');
const { signToken, verifyToken } = require('../src/utils/jwt');
const { authenticate, requirePermission } = require('../src/middleware/auth');
const { createRateLimiter } = require('../src/middleware/rateLimit');
const { createRole, updateRole } = require('../src/controllers/roles.controller');

function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    set(k, v) { this.headers[k.toLowerCase()] = v; return this; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
  return res;
}

describe('JWT utility', () => {
  test('signs and verifies valid tenant-bound token', () => {
    const token = signToken(
      { sub: 'u1', tenantId: 't1', tenantSlug: 'company-a', role: 'owner' },
      { secret: 'test-secret-key-at-least-32-chars-long', expiresInSec: 60 }
    );
    const payload = verifyToken(token, { secret: 'test-secret-key-at-least-32-chars-long' });
    expect(payload.sub).toBe('u1');
    expect(payload.tenantId).toBe('t1');
    expect(payload.tenantSlug).toBe('company-a');
  });

  test('rejects expired token', () => {
    const token = signToken(
      { sub: 'u1', tenantId: 't1', tenantSlug: 'company-a', role: 'owner' },
      { secret: 'test-secret-key-at-least-32-chars-long', expiresInSec: -10 }
    );
    expect(() => verifyToken(token, { secret: 'test-secret-key-at-least-32-chars-long' })).toThrow('expired');
  });

  test('rejects tampered token', () => {
    const token = signToken(
      { sub: 'u1', tenantId: 't1', tenantSlug: 'company-a', role: 'owner' },
      { secret: 'test-secret-key-at-least-32-chars-long', expiresInSec: 60 }
    );
    // Change a decoded byte: the last base64url character holds spare bits, so replacing
    // characters can leave the signature the same.
    const [header, body, signature] = token.split('.');
    const bytes = Buffer.from(signature, 'base64url');
    bytes[bytes.length - 1] ^= 1;
    const tampered = `${header}.${body}.${bytes.toString('base64url')}`;
    expect(() => verifyToken(tampered, { secret: 'test-secret-key-at-least-32-chars-long' })).toThrow('Invalid');
  });
});

describe('Auth & Tenant Isolation middleware', () => {
  test('rejects missing Authorization header with 401', async () => {
    const req = { tenant: { id: 't1', slug: 'company-a' }, db: {}, get: () => '' };
    const next = jest.fn();
    await authenticate(req, mockRes(), next);
    expect(next.mock.calls[0][0].status).toBe(401);
    expect(next.mock.calls[0][0].code).toBe('AUTH_REQUIRED');
  });

  test('rejects Company A token used on Company B tenant with 403 TENANT_MISMATCH', async () => {
    const token = signToken({ sub: 'u1', tenantId: 't1', tenantSlug: 'company-a', role: 'owner' });
    const req = {
      tenant: { id: 't2', slug: 'company-b' },
      db: {},
      get: (h) => (h.toLowerCase() === 'authorization' ? `Bearer ${token}` : ''),
    };
    const next = jest.fn();
    await authenticate(req, mockRes(), next);
    expect(next.mock.calls[0][0].status).toBe(403);
    expect(next.mock.calls[0][0].code).toBe('TENANT_MISMATCH');
  });

  test('requirePermission returns 403 when permission is missing and passes when present', () => {
    const guard = requirePermission('users.create');
    const nextDenied = jest.fn();
    guard({ user: { permissions: ['users.read'] } }, mockRes(), nextDenied);
    expect(nextDenied.mock.calls[0][0].status).toBe(403);

    const nextAllowed = jest.fn();
    guard({ user: { permissions: ['users.read', 'users.create'] } }, mockRes(), nextAllowed);
    expect(nextAllowed).toHaveBeenCalledWith();
  });
});

describe('RBAC privilege escalation protection', () => {
  test('prevents granting permissions the actor does not possess', async () => {
    const req = {
      user: { role: 'admin', permissions: ['users.read', 'users.create'] },
      body: { name: 'custom', permissions: ['roles.manage'] },
      db: {},
    };
    await expect(createRole(req, mockRes())).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  test('prevents modifying own role permissions', async () => {
    const req = {
      user: { role: 'admin', permissions: ['users.read', 'roles.manage'] },
      params: { name: 'admin' },
      body: { permissions: ['users.read'] },
      db: {},
    };
    await expect(updateRole(req, mockRes())).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });
});

describe('Rate limiter', () => {
  test('returns 429 RATE_LIMITED after max requests', () => {
    const limiter = createRateLimiter({ windowMs: 60000, max: 2, keyPrefix: 'test' });
    const req = { ip: '127.0.0.1' };
    const next1 = jest.fn();
    const next2 = jest.fn();
    const next3 = jest.fn();

    limiter(req, mockRes(), next1);
    limiter(req, mockRes(), next2);
    limiter(req, mockRes(), next3);

    expect(next1).toHaveBeenCalledWith();
    expect(next2).toHaveBeenCalledWith();
    expect(next3.mock.calls[0][0].status).toBe(429);
    expect(next3.mock.calls[0][0].code).toBe('RATE_LIMITED');
  });
});

describe('Production wildcard subdomain CORS', () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; jest.resetModules(); });

  test('allows https://<slug>.<BASE_DOMAIN> when CORS_ALLOW_SUBDOMAINS=true and rejects nested/other origins', async () => {
    jest.resetModules();
    process.env.NODE_ENV = 'production';
    process.env.MONGO_URI = 'mongodb://127.0.0.1:27017';
    process.env.JWT_SECRET = 'prod-secret-key-at-least-32-characters-long';
    process.env.BASE_DOMAIN = 'tenantos.com';
    process.env.CORS_ALLOW_SUBDOMAINS = 'true';

    const { createApp } = require('../src/app');
    const app = createApp();

    const allowed = await request(app).get('/api/health').set('Origin', 'https://company-a.tenantos.com');
    expect(allowed.headers['access-control-allow-origin']).toBe('https://company-a.tenantos.com');

    const nested = await request(app).get('/api/health').set('Origin', 'https://a.b.tenantos.com');
    expect(nested.headers['access-control-allow-origin']).toBeUndefined();

    const evil = await request(app).get('/api/health').set('Origin', 'https://evil.com');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });
});
