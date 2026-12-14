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
   `admin` or `tenantos_master`.
5. `getTenantConnection()` returns the cached handle for that `dbName`.
6. Controllers call `getUserModel(req.db)`, so every query runs against the tenant database.

## Key decisions
- **`useDb()` instead of one connection per tenant.** All tenant handles share one socket pool, so the
  number of connections doesn't grow with the number of tenants. Handles are cached in a `Map`. Each entry
  records the slug that owns it, and a slug that doesn't match throws. The cache uses LRU eviction once it
  holds `MAX_TENANT_CONNECTIONS` entries.
- **The master DB is only read.** Tenant records are read with the raw driver and no Mongoose schema, because
  their schema is owned elsewhere and has more fields than the sample (`companyDetails`, `subscription`).
- **No global `User` model.** A model only exists when it is bound to a tenant connection, so a user query
  cannot accidentally go to the master DB.
- **`dbName` is never sent to clients.** `req.tenant` contains only safe fields. `dbName` is kept on a
  non-enumerable `req.tenantDbName`.
- **`trust proxy` is off by default.** `X-Forwarded-Host` is honoured only when `TRUST_PROXY=true`, behind a
  proxy you control.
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
`frontend/src/tenant/slug.js` takes `window.location.host` (for example `company-a.localhost:5173`), removes
the port, and returns the single label in front of `VITE_TENANT_BASE_DOMAIN`. The root domain and nested
subdomains (`a.b.localhost`) resolve no tenant. The frontend never decides on its own that a tenant exists:
`TenantProvider` asks `GET /api/tenant`, and only an active tenant confirmed by the backend unlocks `/login`.

## Testing locally with subdomains
Browsers resolve `*.localhost` to 127.0.0.1, so `http://company-a.localhost:5173` and
`http://company-b.localhost:5173` work without editing `/etc/hosts`. The frontend sends the slug in the
dev-only `X-Tenant-Slug` header to the API on `localhost:4000`. In production the API resolves the tenant
from its own `Host` header instead.

## Security status and next milestone (authentication)
There is **no authentication yet**. Anyone who can reach a tenant's hostname can read and create that tenant's
users. This milestone is **not production-ready**. The next milestone needs:
- Per-tenant users with password hashes (argon2/bcrypt) and a login endpoint.
- JWTs signed with a server-side secret (RS256 or EdDSA preferred) containing `sub`, `tid` (tenant id), `iat`,
  and `exp`, with short-lived access tokens and refresh tokens that can be rotated.
- Auth middleware that runs after `tenantContext` and rejects the request unless `token.tid === req.tenant.id`.
  The token can confirm the tenant but never choose it; routing stays host-based.
- Rate limiting, audit logging, and a unique index on `tenants.slug` (left out because it would change the
  master DB; it needs your approval).
- Then RBAC (milestone 3) and white-label branding.
