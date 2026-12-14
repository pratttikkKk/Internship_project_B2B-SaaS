'use strict';
const request = require('supertest');
const { createApp } = require('../src/app');

const app = createApp();
const ALLOWED = 'http://company-a.localhost:5173';

test('preflight from an allowed origin succeeds with the tenant header allowed', async () => {
  const res = await request(app).options('/api/tenant').set('Origin', ALLOWED)
    .set('Access-Control-Request-Method', 'GET').set('Access-Control-Request-Headers', 'x-tenant-slug');
  expect(res.status).toBe(204);
  expect(res.headers['access-control-allow-origin']).toBe(ALLOWED);
  expect(res.headers['access-control-allow-headers']).toMatch(/x-tenant-slug/i);
});

test('preflight from a disallowed origin is refused', async () => {
  const res = await request(app).options('/api/tenant').set('Origin', 'http://evil.example')
    .set('Access-Control-Request-Method', 'GET');
  expect(res.status).toBe(403);
  expect(res.headers['access-control-allow-origin']).toBeUndefined();
});

test('simple request from a disallowed origin gets no CORS headers', async () => {
  const res = await request(app).get('/api/health').set('Origin', 'http://evil.example');
  expect(res.headers['access-control-allow-origin']).toBeUndefined();
});

test('never responds with a wildcard origin', async () => {
  const res = await request(app).get('/api/health').set('Origin', ALLOWED);
  expect(res.headers['access-control-allow-origin']).toBe(ALLOWED);
});

describe('dev localhost tenant origins', () => {
  test.each([['http://new-tenant.localhost:5173']])('allows %s', async (o) => {
    const res = await request(app).get('/api/health').set('Origin', o);
    expect(res.headers['access-control-allow-origin']).toBe(o);
  });
  test.each([
    ['http://a.b.localhost:5173'], ['http://x.localhost:9999'], ['https://x.localhost.evil.com:5173'],
    ['http://x.localhost:5173.evil.com'], ['http://evil.com'],
  ])('rejects %s', async (o) => {
    const res = await request(app).get('/api/health').set('Origin', o);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
  test('is forced off in production', () => {
    jest.resetModules();
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    expect(require('../src/config/env').corsDevTenantOrigins).toBe(false);
    expect(require('../src/config/env').allowDevTenantHeader).toBe(false);
    process.env.NODE_ENV = prev;
  });
});
