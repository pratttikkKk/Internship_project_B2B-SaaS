'use strict';
/**
 * Unit tests for wildcard-subdomain slug extraction in each environment.
 * No database access: only the hostname/header parsing is exercised.
 */
const fakeReq = (hostname, headers = {}) => ({
  hostname,
  get: (name) => headers[name.toLowerCase()],
});

function loadResolver(env) {
  jest.resetModules();
  const saved = { ...process.env };
  Object.assign(process.env, env);
  const { extractSlug } = require('../src/services/tenantResolver');
  process.env = saved;
  return extractSlug;
}

describe('production', () => {
  const extractSlug = loadResolver({ NODE_ENV: 'production', BASE_DOMAIN: 'tenantos.com', ALLOW_DEV_TENANT_HEADER: 'true' });

  test('resolves the tenant from <slug>.<BASE_DOMAIN>', () => {
    expect(extractSlug(fakeReq('company-a.tenantos.com'))).toEqual({ slug: 'company-a', source: 'hostname' });
  });

  test('ignores X-Tenant-Slug even when ALLOW_DEV_TENANT_HEADER=true', () => {
    const r = extractSlug(fakeReq('company-a.tenantos.com', { 'x-tenant-slug': 'company-b' }));
    expect(r.slug).toBe('company-a');
    expect(r.source).toBe('hostname');
  });

  test('header alone cannot select a tenant', () => {
    expect(extractSlug(fakeReq('tenantos.com', { 'x-tenant-slug': 'company-b' })).slug).toBeNull();
  });

  test('*.localhost is not accepted', () => {
    expect(extractSlug(fakeReq('company-a.localhost')).slug).toBeNull();
  });

  test('root domain and foreign domains resolve no tenant', () => {
    expect(extractSlug(fakeReq('tenantos.com')).slug).toBeNull();
    expect(extractSlug(fakeReq('company-a.evil.com')).slug).toBeNull();
  });

  test('nested subdomains are rejected', () => {
    expect(extractSlug(fakeReq('x.company-a.tenantos.com')).slug).toBeNull();
  });
});

describe('development', () => {
  const extractSlug = loadResolver({ NODE_ENV: 'development', BASE_DOMAIN: 'tenantos.com', ALLOW_DEV_TENANT_HEADER: 'false' });

  test('accepts <slug>.localhost', () => {
    expect(extractSlug(fakeReq('company-b.localhost')).slug).toBe('company-b');
  });

  test('header is ignored unless ALLOW_DEV_TENANT_HEADER=true', () => {
    expect(extractSlug(fakeReq('localhost', { 'x-tenant-slug': 'company-a' })).slug).toBeNull();
  });
});
