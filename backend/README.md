# TenantOS Backend

Multi-tenant B2B SaaS backend: tenant routing, login, users, roles and branding.

One Express API serves every company. Each request is matched to a tenant. The tenant is checked against
the master database (`tenantos_master.tenants`) and then routed to that tenant's own MongoDB database
(`tenant_<slug>`).

## Requirements
- Node.js >= 20
- MongoDB running locally at `mongodb://127.0.0.1:27017`

## Setup
```bash
cd backend
npm install
cp .env.example .env     # then adjust; never commit .env
npm run dev              # or: npm start
```

| Script | Purpose |
|---|---|
| `npm run db:check` | Check the `MONGO_URI` connection and list tenants (read-only) |
| `npm run db:copy` | Copy local tenant data to `MONGO_URI` (dry run unless you add `-- --apply`) |

## Try it (development)
```bash
curl localhost:4000/api/health
curl -H "X-Tenant-Slug: company-a" localhost:4000/api/tenant
curl -H "Host: company-b.localhost" localhost:4000/api/tenant
# Users and roles need a login: send the token from this reply as "Authorization: Bearer <token>"
curl -X POST -H "X-Tenant-Slug: company-a" -H "Content-Type: application/json" \
     -d '{"email":"admin@company-a.com","password":"<password>"}' localhost:4000/api/auth/login
```
`X-Tenant-Slug` works only when `NODE_ENV` is `development` or `test` **and** `ALLOW_DEV_TENANT_HEADER=true`.
In production it is always ignored.

## Tests
```bash
npm test                 # all tests (unit + integration)
npm run test:unit        # unit tests only (no database required)
npm run test:integration # integration tests
```
The tests start their own in-memory MongoDB, so no database needs to be running. One suite, `realMaster.test.js`, is
skipped unless `REAL_MASTER_URI` names a local MongoDB; it then reads the real `tenantos_master` without writing to it.

## Docs
- [Company registration and tenant provisioning](docs/PROVISIONING.md)
- [Connecting to MongoDB Atlas](docs/MONGODB_ATLAS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API reference](docs/API.md)
- [Database structure](docs/DATABASE.md)

## CORS
Only the exact origins in `CORS_ORIGINS` get CORS headers. A wildcard (`*`) is never sent. In development,
`CORS_ALLOW_LOCALHOST_TENANTS=true` also allows `http://<slug>.localhost:<FRONTEND_DEV_PORT>`, so that an
unknown tenant gets a real 404 instead of a CORS failure. That option is forced off when `NODE_ENV=production`.


## Documentation

- [Database Connection Manager](docs/db-connection-manager.md): shared connection pool, tenant cache, tenant isolation
- [RBAC: roles and permissions](docs/rbac.md): permissions, default and custom roles, safety rules
- [Database structure](docs/DATABASE.md): master registry, users and roles collections