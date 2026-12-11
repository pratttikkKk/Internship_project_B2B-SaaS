# TenantOS (Backend)

A multi-tenant B2B SaaS backend API built with Node.js, Express, and MongoDB/Mongoose. A single Express application serves multiple tenants, isolating each tenant's data into its own MongoDB database (`tenant_<slug>`) resolved from a central master registry (`tenantos_master.tenants`).

## Technology Stack

- **Runtime**: Node.js >= 20 (see `.nvmrc`)
- **Framework**: Express 4
- **Database**: MongoDB + Mongoose 8
- **Testing**: Jest 30 + Supertest 7

## Folder Structure

```text
TenantOS/
├── backend/
│   ├── src/
│   │   ├── config/          Environment configuration & startup validation
│   │   ├── controllers/     Request handlers (companies, users)
│   │   ├── db/              Master connection & per-tenant connection manager
│   │   ├── middleware/      CORS, tenantContext, errorHandler
│   │   ├── models/          Mongoose schemas (User)
│   │   ├── routes/          API route definitions
│   │   ├── services/        Tenant resolver & tenant provisioning
│   │   ├── utils/           AppError, asyncHandler, validators, password, naming
│   │   ├── app.js           Express app factory
│   │   └── server.js        HTTP server entry point
│   ├── tests/               Unit & integration tests
│   ├── scripts/             DB check & Atlas copy utilities
│   ├── docs/                Architecture, API, DB, and Atlas documentation
│   ├── package.json
│   └── .env.example
├── scripts/
│   └── setup.mjs            Local setup helper
├── .gitignore
├── package.json             Root convenience scripts
└── README.md
```

## Installation & Setup

1. Install dependencies and initialize `backend/.env` from `backend/.env.example`:
   ```bash
   npm run setup
   ```
   Or install manually:
   ```bash
   npm --prefix backend install
   cp backend/.env.example backend/.env
   ```
2. Configure `backend/.env` with your local MongoDB or MongoDB Atlas `MONGO_URI`.

## Environment Variables

See `backend/.env.example` for all variables and safe defaults:

| Variable | Description | Default |
|---|---|---|
| `NODE_ENV` | `development`, `test`, or `production` | `development` |
| `PORT` | API server port | `4000` |
| `MONGO_URI` | MongoDB connection string (required in `production`) | `mongodb://127.0.0.1:27017` |
| `MASTER_DB_NAME` | Master registry database name | `tenantos_master` |
| `TENANTS_COLLECTION` | Master tenants collection name | `tenants` |
| `BASE_DOMAIN` | Production base domain (`<slug>.<BASE_DOMAIN>`) | `tenantos.local` |
| `ALLOW_DEV_TENANT_HEADER` | Allow `X-Tenant-Slug` in dev/test (forced off in prod) | `false` |
| `ALLOW_TENANT_PROVISIONING` | Enable `POST /api/companies/register` | `false` |
| `CORS_ORIGINS` | Comma-separated allowed origins | `""` |
| `CORS_ALLOW_LOCALHOST_TENANTS` | Allow `http://<slug>.localhost:<FRONTEND_DEV_PORT>` in dev/test | `false` |
| `TRUST_PROXY` | Trust `X-Forwarded-Host` behind a reverse proxy | `false` |
| `MAX_TENANT_CONNECTIONS` | LRU cache limit for tenant DB handles | `100` |

## Running the Backend

```bash
npm run dev      # Watch mode (node --watch src/server.js)
npm start        # Production start (node src/server.js)
```

## Running Tests

- **Unit tests** (no database required):
  ```bash
  npm run test:unit
  ```
- **Integration tests** (requires local MongoDB on `127.0.0.1:27017`):
  ```bash
  npm run test:integration
  ```
- **All tests**:
  ```bash
  npm test
  ```

## Tenant Resolution & Database Isolation

1. `extractSlug` reads `req.hostname` (matching `<slug>.<BASE_DOMAIN>` or `<slug>.localhost` in dev/test; nested subdomains are rejected) or `X-Tenant-Slug` in dev/test when `ALLOW_DEV_TENANT_HEADER=true`.
2. `resolveTenantBySlug` queries `tenantos_master.tenants` by `slug`, rejecting missing (`400`), malformed (`400`), unknown (`404`), inactive (`403`), or misconfigured (`500`) tenants.
3. `tenantConnectionManager` calls `getMasterConnection().useDb(dbName, { useCache: true })` with LRU eviction and slug-ownership verification, attaching `req.tenant` and `req.db` via `tenantContext`.

## API Endpoint Summary

| Method | Endpoint | Scope | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Server & master DB health check |
| `POST` | `/api/companies/register` | Platform | Provision a new tenant (rate-limited, gated by `ALLOW_TENANT_PROVISIONING`) |
| `GET` | `/api/tenant` | Tenant | Return resolved tenant metadata |
| `POST` | `/api/auth/login` | Tenant | Authenticate user and issue tenant-bound JWT (rate-limited) |
| `GET` | `/api/auth/me` | Tenant + Auth | Return authenticated user and permissions |
| `GET` | `/api/users` | Tenant + `users.read` | List users in the tenant's DB |
| `POST` | `/api/users` | Tenant + `users.create` | Create a user in the tenant's DB |
| `GET` | `/api/users/:id` | Tenant + `users.read` | Get a user by ID in the tenant's DB |
| `GET` | `/api/roles` | Tenant + `roles.read` | List tenant-scoped roles |
| `POST` | `/api/roles` | Tenant + `roles.manage` | Create a tenant-scoped role |
| `PATCH` | `/api/roles/:name` | Tenant + `roles.manage` | Update role permissions |

## Production Wildcard DNS & HTTPS

- Configure a wildcard DNS `A`/`CNAME` record for `*.<BASE_DOMAIN>` pointing to your reverse proxy / load balancer.
- Terminate TLS (HTTPS) at the reverse proxy, forward `Host` / `X-Forwarded-Host`, and set `TRUST_PROXY=true` and `CORS_ALLOW_SUBDOMAINS=true`.
- Set strong `JWT_SECRET` (min 32 chars) and `MONGO_URI` in production; startup validation fails fast if missing.
