# Architecture

```
src/
  config/env.js                  env-based config (dev header forced off in production)
  db/masterConnection.js         single Mongoose connection → tenantos_master
  db/tenantConnectionManager.js  per-tenant handle cache (useDb on the shared pool)
  services/tenantResolver.js     host/dev-header → slug → master lookup → validation
  middleware/tenantContext.js    sets req.tenant (safe info) and req.db (tenant connection)
  middleware/errorHandler.js     consistent {success:false,error:{code,message}} responses
  models/user.model.js           getUserModel(conn), with no global model
  controllers/, routes/, utils/  HTTP handlers, routing, validation
```

## Request flow
1. `tenantContext` calls `resolveTenant(req)`.
2. The slug is taken from the **hostname** `<slug>.<BASE_DOMAIN>` (in non-production, `<slug>.localhost` too).
   In development only, the `X-Tenant-Slug` header can be used instead. The body and query string are never read.
3. The slug is checked against a DNS-label pattern, then looked up with `findOne({ slug })`. This is an exact
   string match, so query-operator injection is not possible.
4. The tenant must exist (otherwise 404) and have `status: "active"` (otherwise 403). Its `dbName` must match
   `tenant_<slug>`; otherwise the request fails closed with 500, so a bad master record can't point at
   `admin`, `tenantos_master` or another tenant's database.
5. `getTenantConnection()` returns the cached handle for that `dbName`.
6. Controllers call `getUserModel(req.db)`, so every query runs against the tenant database.

## Key decisions
- **`useDb()` instead of one connection per tenant.** All tenant handles share one socket pool, so the
  number of connections doesn't grow with the number of tenants. Handles are cached in a `Map`. Each entry
  records the slug that owns it, and a slug that doesn't match throws. The cache uses LRU eviction once it
  holds `MAX_TENANT_CONNECTIONS` entries.
- **The master DB is written in two places only:** company registration (`services/tenantProvisioning.js`) and
  `PATCH /api/tenant/branding`, which changes only `branding.*` and `updatedAt`. Tenant records are used through the raw
  driver without a Mongoose schema.
- **No global `User` model.** A model only exists when it is bound to a tenant connection, so a user query
  cannot accidentally go to the master DB.
- **`dbName` is never sent to clients.** `req.tenant` contains only safe fields. `dbName` is kept on a
  non-enumerable `req.tenantDbName`.
- **`trust proxy` is off by default.** `X-Forwarded-*` headers are honoured only from the proxies named in
  `TRUST_PROXY`: a hop count (`1`) or a list of addresses (`10.0.0.5,172.16.0.0/12`). `true` is refused at
  startup, because any client could then invent a new IP per request and avoid the login limit. A hop count is only
  safe if clients cannot reach the app directly, and the proxy must overwrite `X-Forwarded-Host`.
- **Tenant records are not cached.** Each request does one master lookup, so deactivating a tenant takes
  effect immediately. A short TTL cache can be added later if the lookup becomes a bottleneck.

## Master database and tenant registry
`tenantos_master.tenants` is the only place that maps a subdomain to a database. Each record holds the
`slug` (the subdomain label), the `status` (`active` is required) and the `dbName`, plus display fields
(`name`, `branding`, `companyDetails`, `subscription`). See [DATABASE.md](DATABASE.md).
The registry stores a **database name, not a connection string**. All tenant databases live on the cluster
that `MONGO_URI` points to, so no credentials are kept in tenant records.

If a tenant ever needs its own cluster, add a field such as `connectionSecretRef` holding the **name** of a
secret (an environment variable, or a key in a secrets manager such as AWS Secrets Manager or Vault). Resolve
it on the server when the connection is opened. Never store a plaintext connection string or password in a
tenant document.

## Tenant connection lifecycle
1. **Startup:** `connectMaster()` opens one connection to the cluster. If it fails, the server exits.
2. **First request for a tenant:** `getTenantConnection()` checks the `dbName` (it must be `tenant_<slug>`
   and not the master DB), then calls `baseConnection.useDb(dbName)` and caches the handle by `dbName`
   together with the slug that owns it.
3. **Later requests:** the cached handle is reused. No new sockets are opened, because `useDb` shares the
   base connection's pool.
4. **Eviction:** after `MAX_TENANT_CONNECTIONS` tenants, the least recently used handle is dropped from the
   cache. It doesn't need closing, because it shares the pool.
5. **Shutdown:** `SIGINT`/`SIGTERM` closes the HTTP server, then the base connection.
6. **Database creation:** MongoDB creates `tenant_<slug>` on its first write. A database can only be reached
   through a registry record, so a client-supplied slug that isn't registered never creates one.

## Frontend hostname detection
`frontend/src/services/tenantservice.js` takes `window.location.host` (for example `company-a.localhost:5173`),
removes the port, and returns the single label in front of `.localhost` or `VITE_TENANT_BASE_DOMAIN`. The root domain
and nested subdomains (`a.b.localhost`) resolve no tenant. The frontend never decides on its own that a tenant exists:
`TenantAuthProvider` asks `GET /api/tenant`, and only an active tenant confirmed by the backend shows a login form.

## Testing locally with subdomains
Browsers resolve `*.localhost` to 127.0.0.1, so `http://company-a.localhost:5173` and
`http://company-b.localhost:5173` work without editing `/etc/hosts`. Vite forwards `/api` to port 4000 and keeps the
`Host` header, so the backend resolves the tenant from the hostname, as in production. The dev-only `X-Tenant-Slug`
header is sent only for `http://localhost:5173/?tenant=<slug>` or when `VITE_API_BASE_URL` is set.

## Security status
- **Authentication:** `POST /api/auth/login` checks an scrypt password hash and issues an HS256 JWT signed with `JWT_SECRET`.
  It holds the user id, tenant id, tenant slug, role and `tokenVersion`, and expires after `JWT_EXPIRES_IN_SEC` (1 hour).
- **Tenant binding:** `middleware/auth.js` runs after `tenantContext` and answers `403 TENANT_MISMATCH` unless the token's
  tenant is the one resolved from the hostname. The token can confirm the tenant but never choose it.
- **Revocation:** a password change or a deactivation raises the user's `tokenVersion`, which ends every older session.
- **Authorization:** each user, role and branding route needs a permission, read from the tenant's own roles on every request.
  The built-in roles are `owner`, `admin` and `member`; a tenant can add custom roles.
- **Rate limits:** failed logins (`services/loginThrottle.js`) and company registration (`middleware/rateLimit.js`).

Public without login: `GET /api/health`, `GET /api/tenant`, login, and registration when `ALLOW_TENANT_PROVISIONING=true`.

Not available: refresh tokens, two-factor login and audit logging. Rate-limit counters are kept in memory, per process.
