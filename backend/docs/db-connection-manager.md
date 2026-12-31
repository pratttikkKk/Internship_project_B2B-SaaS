# Database Connection Manager

Owner: Member 1 · Scope: Mongoose connection pooling, tenant database connections, connection caching.

TenantOS uses **one MongoDB database per tenant** (`tenant_<slug>`) plus one **master database** (`tenantos_master`) that holds the tenant registry. This module decides *how the backend connects* to those databases and guarantees that a request for tenant A can never receive tenant B's connection.

## Files

| File | Responsibility |
|---|---|
| `src/db/masterConnection.js` | Opens the single shared Mongoose connection (master DB + socket pool). |
| `src/db/tenantConnectionManager.js` | Hands out and caches one database handle per tenant, enforces isolation and a size limit. |
| `src/utils/tenantNaming.js` | Slug / database-name rules (`tenant_<slug>`), reserved slugs. |
| `src/config/env.js` | Reads and validates the settings listed below. |
| `src/server.js` | Connects the master DB on start, closes it on `SIGINT` / `SIGTERM`. |
| `tests/tenantConnectionManager.test.js` | 22 unit tests for the manager (caching, eviction, isolation, pooling). |

## How it works

```mermaid
sequenceDiagram
    participant Req as HTTP request
    participant MW as tenantContext middleware
    participant M as Master DB (registry)
    participant TM as tenantConnectionManager
    participant P as Shared socket pool

    Req->>MW: request for acme.<BASE_DOMAIN>
    MW->>M: look up tenant "acme" (slug, dbName)
    M-->>MW: { slug: "acme", dbName: "tenant_acme" }
    MW->>TM: getTenantConnection({ slug, dbName })
    alt handle already cached
        TM-->>MW: cached handle (stats.reused + 1)
    else first use
        TM->>P: masterConnection.useDb("tenant_acme")
        TM-->>MW: new handle, stored in cache (stats.created + 1)
    end
    MW->>P: queries run on tenant_acme only
```

1. **One socket pool.** `masterConnection.js` creates a single `mongoose.createConnection(...)` pointed at the master database. Its pool size is `MONGO_MAX_POOL_SIZE`.
2. **Tenant databases are derived, not opened separately.** For each tenant the manager calls `useDb(dbName, { useCache: true })` on that master connection. All tenant handles therefore **share the same underlying pool**; 100 tenants do not open 100 pools.
3. **Handles are cached.** The manager keeps `Map<dbName, { slug, conn, lastUsed }>`. A repeated request for the same tenant returns the cached handle and increases `stats.reused`.
4. **Bounded cache (LRU).** When the cache reaches `MAX_TENANT_CONNECTIONS`, the least recently used entry is dropped before a new one is added. Dropping an entry also makes Mongoose forget the handle and its models, so memory stays bounded. Nothing is closed because the pool is shared, and requests already using the handle finish normally.
5. **Clean shutdown.** `server.js` calls `disconnectMaster()` on `SIGINT` / `SIGTERM`, which closes the shared pool.

## Public API

### `masterConnection.js`

| Function | Behaviour |
|---|---|
| `connectMaster(opts?)` | Opens the shared connection. Safe to call many times: returns the existing connection if ready and shares an in-flight attempt instead of opening a second one. On failure it closes the half-open connection and throws `Unable to connect to MongoDB: ...` (original error in `error.cause`). |
| `getMasterConnection()` | Returns the connection or throws `Master database is not connected. Call connectMaster() first.` |
| `getTenantsCollection(name?)` | Raw driver collection for the tenant registry. |
| `disconnectMaster()` | Closes the shared connection. |

### `tenantConnectionManager.js`

| Function | Behaviour |
|---|---|
| `getTenantConnection({ slug, dbName })` | Synchronous. Returns the cached handle or creates one. Throws on invalid input (see Safety rules). |
| `getStats()` | `{ cachedConnections, created, reused }`, useful for monitoring and demos. |
| `removeTenantConnection(dbName)` | Removes one entry from the cache. Returns `true` / `false`. |
| `clearTenantConnections()` | Empties the cache and resets stats (used by tests). |

Typical use (already wired in `src/middleware/tenantContext.js` and `src/services/tenantProvisioning.js`):

```js
const { getTenantConnection } = require('../db/tenantConnectionManager');

const conn = getTenantConnection({ slug: tenant.slug, dbName: tenant.dbName });
const Users = conn.collection('users');
```

## Safety rules (tenant isolation)

`getTenantConnection` refuses to open a connection when:

- the tenant object is missing, or the **slug** is invalid (lowercase letters, digits and single hyphens, 2 to 63 characters);
- the **dbName** is not exactly `tenant_<slug>` of the same tenant (so `admin`, `local`, `config`, the master DB and other tenants' DBs can never be selected);
- the dbName equals the master database name;
- a cached dbName is requested by a **different slug** than the one that owns it (`ownership mismatch`).

The `dbName` always comes from the master registry on the server, never from client input. `tenantNaming.js` also reserves platform words such as `www`, `api`, `admin` and `login` so they cannot be registered as tenant slugs.

## Configuration

Set in `backend/.env` (template in `backend/.env.example`):

| Variable | Default | Meaning |
|---|---|---|
| `MONGO_URI` | `mongodb://127.0.0.1:27017` | MongoDB server or Atlas connection string (required in production). Never commit real credentials. |
| `MASTER_DB_NAME` | `tenantos_master` | Database holding the tenant registry. |
| `TENANTS_COLLECTION` | `tenants` | Registry collection name. |
| `MONGO_MAX_POOL_SIZE` | `20` | Socket pool size of the shared connection (valid range 1 to 500). All tenants share it. |
| `MAX_TENANT_CONNECTIONS` | `100` | Maximum cached tenant handles before LRU eviction starts. |
| `MONGO_OPERATION_TIMEOUT_MS` | `10000` | Longest wait for one reply, a new socket or a free pool slot (minimum 100). The API then answers `503`. With a frozen server a request can take this plus the server selection timeout, because the driver retries once. |
| `MONGO_SERVER_SELECTION_TIMEOUT_MS` | `10000` | How long to wait for a server before failing. Atlas needs a little longer than local. |

An invalid `MONGO_MAX_POOL_SIZE` stops the app at startup with a clear error.

## Design decisions

- **`useDb()` on one connection instead of one `createConnection()` per tenant.** One pool keeps the number of sockets predictable and is cheaper on Atlas connection limits. Trade-off: all tenants compete for the same pool, so a very busy tenant can use many pool slots. Raise `MONGO_MAX_POOL_SIZE` if needed.
- **Two separate limits.** `MONGO_MAX_POOL_SIZE` limits sockets; `MAX_TENANT_CONNECTIONS` limits cached handles (memory). They answer different questions.
- **LRU eviction by `lastUsed`.** Simple and predictable. The scan is linear in cache size, which is fine for the limit of 100.
- **Synchronous API.** `useDb` returns a handle immediately, so callers do not need `await`.
- **Fail-safe naming.** Names are derived server-side from validated slugs; the manager re-validates them even if callers are trusted.

## Testing

```bash
cd backend
npm install
npm test -- tenantConnectionManager.test.js   # this module only
npm test                                      # full suite
```

Tests run against an **in-memory MongoDB** (`mongodb-memory-server`, started by `tests/globalSetup.js`), so no local MongoDB install is needed and no real or shared database is touched. Test data lives in `tenantos_test_master` and `tenant_test-*` databases and is dropped afterwards.

Covered by `tenantConnectionManager.test.js`:

- same tenant returns the same handle; 10 calls produce 1 create and 9 reuses;
- different tenants get different handles bound to their own database;
- `removeTenantConnection` and `clearTenantConnections`;
- LRU eviction at the configured limit;
- configured pool size is applied, and tenant handles share the master pool;
- data written in tenant A is not visible in tenant B;
- rejection of null tenants, `admin`, the master database, bad slugs, missing dbName and ownership mismatch;
- slug validation rules in `tenantNaming`.

## Running the app locally

1. Copy `backend/.env.example` to `backend/.env` and set `MONGO_URI` (local MongoDB, Docker or your own Atlas cluster).
2. `cd backend && npm install && npm run dev`
3. Seed demo tenants once: `npm run db:seed`, then `npm run db:check`. Seeding refuses a MongoDB that is not local unless you add `-- --allow-remote`.
4. `npm run db:check` lists the tenants, opens a cached handle for each active one, and prints the connection cache stats (cached, created, reused, pool size, cache limit).

Look for `[mongo] connected to ... master database "tenantos_master"` in the log.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `Master database is not connected. Call connectMaster() first.` | `connectMaster()` failed or was never awaited; check `MONGO_URI` and the log above the error. |
| `Unable to connect to MongoDB: ...` / server selection timeout | MongoDB not running, wrong URI, or your IP is not allowed in Atlas Network Access. |
| `Tenant not found` in the browser | The tenant is missing from the master DB; run `npm run db:seed`. |
| `Invalid MONGO_MAX_POOL_SIZE configuration` | Value is not an integer between 1 and 500. |
| `Refusing to open tenant connection` | Slug or dbName broke the naming rules above. |

| `EADDRINUSE: address already in use :::4000` | An old backend is still running. Stop it with `lsof -ti :4000 \| xargs kill`, then start again. |
| `Found another Vite dev process ... 5173` | An old frontend is still running. Run `lsof -ti :5173 \| xargs kill`, or close the old terminal. |
| Works on one Wi-Fi, times out on another (Atlas) | Your public IP changed. Add it under Atlas, Network Access, Add Current IP Address. |

## Known limitations

- Cache and stats are per Node.js process; running several instances means each has its own cache.
- Eviction is not tied to idle time, only to the size limit.
