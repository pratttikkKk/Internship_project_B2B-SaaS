# TenantOS — Multi-Tenant B2B SaaS Platform

Collaborative internship project implementing a multi-tenant B2B SaaS web application with **Express + MongoDB (Master DB & Isolated Per-Tenant DBs)** and **React + Vite (Wildcard Subdomain UI, JWT Auth & RBAC)**.

---

## Week 1 & Week 2 Architecture (Completed & Integrated)

1. **Week 1 — Tenant Resolution & Wildcard UI:**
   - Express resolves the active tenant from wildcard subdomains (`<slug>.<BASE_DOMAIN>` in production, or `<slug>.localhost` / dev `X-Tenant-Slug` header in development).
   - The Master MongoDB registry (`tenantos_master.tenants`) maps each subdomain `slug` to its isolated tenant database (`tenant_<slug>`) and branding/subscription metadata.
   - React Router + `TenantAuthProvider` read `window.location.host` (or optional `?tenant=<slug>` query override) and query `GET /api/tenant` to display the tenant-branded login screen or handle unknown/inactive subdomains (`404`/`403`).
2. **Week 2 — Data Segregation, Pooling & Dynamic Theming (White-Labeling UI):**
   - **Data Segregation & Pooling:** `masterConnection` opens one shared Mongoose socket pool (`MONGO_MAX_POOL_SIZE`, default `20`), and `tenantConnectionManager` derives and caches per-tenant database handles (`useDb`) with strict `tenant_<slug>` validation, slug-ownership verification, and LRU eviction (`MAX_TENANT_CONNECTIONS`). Cross-tenant tokens (`403 TENANT_MISMATCH`) and cross-tenant DB queries are blocked.
   - **Dynamic Theming & White-Labeling:** `TenantAuthContext` fetches the tenant's brand settings from `GET /api/tenant` and updates global CSS variables (`--tenant-primary`, `--tenant-logo`, `--tenant-logo-url`) and dynamic SVG/text logos across every page. Owners (`branding.manage`) can live-update branding via `PATCH /api/tenant/branding` on `/tenants`.
3. **RBAC & User/Role Management:**
   - Protected workspace routes (`/dashboard`, `/tenants`, `/users`, `/roles`, `/projects`, `/analytics`, `/settings`) enforce tenant-bound JWT authentication and RBAC permissions (`users.read`, `users.create`, `users.update`, `users.delete`, `roles.read`, `roles.manage`, `branding.manage`).

---

## Project Structure

```text
Internship_project_B2B-SaaS/
├── .github/workflows/ci.yml        # GitHub Actions CI (frontend lint/build + backend tests)
├── backend/
│   ├── docs/                       # API, Architecture, Database, Atlas, Provisioning docs
│   ├── scripts/
│   │   ├── seed.js                 # Idempotent demo tenant & user seeding (acme, globex, company-a, company-b)
│   │   ├── db-check.js             # Read-only MongoDB & tenant verification
│   │   └── copy-to-atlas.js        # Local-to-Atlas migration utility
│   ├── src/
│   │   ├── config/env.js           # Environment config & production validation
│   │   ├── controllers/            # auth, companies, users, roles
│   │   ├── db/                     # masterConnection & tenantConnectionManager
│   │   ├── middleware/             # cors, tenantContext, auth, rateLimit, errorHandler
│   │   ├── models/                 # Tenant-bound User & Role Mongoose models
│   │   ├── routes/index.js         # REST API routes under /api
│   │   └── services/               # tenantResolver & tenantProvisioning
│   ├── tests/                      # Jest + Supertest unit & integration suites
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/             # DashboardLayout, Navbar, Sidebar, ProtectedRoute
│   │   ├── context/                # TenantAuthContext (Master DB resolution + JWT/RBAC session)
│   │   ├── pages/                  # Login, Dashboard, Tenants, Users, Roles, Projects, Analytics, Settings
│   │   ├── services/               # api.js (shared HTTP client) & tenantservice.js (host parser)
│   │   └── App.jsx                 # React Router routes with permission guards
│   └── vite.config.js              # Wildcard *.localhost support + /api proxy to backend (:4000)
├── scripts/
│   ├── setup.mjs                   # One-command setup (env, npm ci for backend+frontend, DB seed)
│   └── dev.mjs                     # Starts backend (:4000) and frontend (:5173) together
├── package.json                    # Unified root scripts
└── REQUIREMENTS.md                 # Prerequisites & dependency overview
```

---

## Quick Start (Run Locally)

> Prerequisites: **Node.js 20+** and **MongoDB** running locally on `127.0.0.1:27017` (or a MongoDB Atlas URI in `backend/.env`). See [REQUIREMENTS.md](./REQUIREMENTS.md).

### 1. Clone, Install & Seed
```bash
git clone https://github.com/pratttikkKk/Internship_project_B2B-SaaS.git
cd Internship_project_B2B-SaaS
git checkout feature/Pratik
npm run setup
```
`npm run setup` automatically:
- Creates `backend/.env` from `backend/.env.example` (with `ALLOW_TENANT_PROVISIONING=true` for local dev)
- Installs dependencies in both `backend/` and `frontend/`
- Seeds sample tenants (`acme`, `globex`, `company-a`, `company-b`) if a local MongoDB is reachable. With a remote `MONGO_URI` such as Atlas nothing is written; to do that on purpose, run `npm --prefix backend run db:seed -- --allow-remote`

### 2. Start Backend & Frontend Together
```bash
npm run dev
```
- **Backend API:** `http://127.0.0.1:4000/api/health`
- **Frontend App:** `http://localhost:5173`

*(Or run them in separate terminals: `npm run dev:backend` and `npm run dev:frontend`.)*

### 3. Test Week 1 Wildcard Subdomain Routing & Login
Open any of these URLs in Chrome, Edge, or Firefox (they resolve `*.localhost` automatically):

| Workspace | URL | Demo Owner Email | Password |
|---|---|---|---|
| Platform Portal + Registration | `http://localhost:5173` | — | — |
| ACME Technologies | `http://acme.localhost:5173` | `admin@acme.com` | `Admin@123456!` |
| Globex Solutions | `http://globex.localhost:5173` | `admin@globex.com` | `Admin@123456!` |
| Company A | `http://company-a.localhost:5173` | `admin@company-a.com` | `Admin@123456!` |
| Company B | `http://company-b.localhost:5173` | `admin@company-b.com` | `Admin@123456!` |
| Unknown Subdomain Test (`404`) | `http://unknown.localhost:5173` | — | — |

You can also test via query parameter on bare localhost: `http://localhost:5173/?tenant=acme`.

---

## How Team Members Run From Other Branches

All GitHub branches (`main`, `feature/Love`, `feature/Avinesh`, `feature/Pratik`, `feature/charitha`) have been fetched and unified into `feature/Pratik`. Here is how anyone on another branch can get and run the complete integrated application:

### Option A — Switch directly to the integrated branch
```bash
git fetch --all --prune
git checkout feature/Pratik
git pull origin feature/Pratik
npm run setup
npm run dev
```

### Option B — Keep working on your own branch (e.g. `feature/Love`, `feature/Avinesh`, `feature/charitha`)
If you want to bring all integrated backend + frontend code into your own branch and run it there:
```bash
# 1. Fetch latest branches from GitHub
git fetch --all --prune

# 2. Switch to your branch (example: feature/charitha)
git checkout feature/<your-branch>

# 3. Merge the integrated branch into yours (once merged to main, you can use origin/main)
git merge origin/feature/Pratik

# 4. Install dependencies, configure backend/.env, and seed MongoDB
npm run setup

# 5. Start the full stack
npm run dev
```
> **Note for `main`:** Once the pull request from `feature/Pratik` is merged into `main`, every teammate can simply run:
> ```bash
> git checkout main
> git pull origin main
> git checkout feature/<your-branch>
> git merge main
> npm run setup
> npm run dev
> ```

---

## Available Scripts (Repo Root)

| Command | Description |
|---|---|
| `npm run setup` | Creates `backend/.env`, installs backend + frontend deps (`npm ci`), and seeds a local MongoDB |
| `npm run dev` | Starts Express backend (`:4000`) and Vite frontend (`:5173`) concurrently |
| `npm run dev:backend` | Starts only the backend server in watch mode |
| `npm run dev:frontend` | Starts only the frontend Vite server |
| `npm test` | Runs all backend Jest unit + integration tests (starts its own in-memory MongoDB) |
| `npm run test:unit` | Runs backend unit tests (no MongoDB required) |
| `npm run test:integration` | Runs backend integration tests (starts its own in-memory MongoDB) |
| `npm run lint` | Runs ESLint across `frontend` |
| `npm run build` | Builds frontend production bundle into `frontend/dist` |
| `npm run db:check` | Checks MongoDB connectivity and lists registered tenants |
| `npm --prefix backend run db:seed` | Seeds demo tenants (`acme`, `globex`, `company-a`, `company-b`) idempotently; refuses a non-local MongoDB |

---

## How the Frontend Reaches the Backend

The browser calls `/api/...` on the page's own address. In development Vite forwards that to `127.0.0.1:4000` and keeps
the hostname, so the backend reads the tenant from `acme.localhost`. No frontend settings are needed for this.

| Backend setting (`backend/.env`) | What the frontend needs from it |
| :--- | :--- |
| `PORT=4000` | Must match the proxy target in `frontend/vite.config.js`. |
| `ALLOW_DEV_TENANT_HEADER=true` | Needed for `http://localhost:5173/?tenant=acme`. Development only. |
| `ALLOW_TENANT_PROVISIONING=true` | Needed for "Register New Company Workspace". When it is off, the form shows that registration is disabled. |
| `BASE_DOMAIN` | In production, must equal `VITE_TENANT_BASE_DOMAIN` (see `frontend/.env.example`). |

In production, serve the built frontend and `/api` from the same tenant hostname, and have the proxy pass the original
`Host` header on: the backend uses nothing else to find the tenant.

## Not Available Yet

- **User search and filters cover one page (50 users).** `GET /api/users` accepts only `limit` and `skip`.
- **Projects, Analytics, dashboard revenue/activity, and the notification and two-factor settings** have no backend.
  Projects and Analytics are hidden; the others show sample data marked **DEMO DATA**. See [docs/FUTURE_ROADMAP.md](./docs/FUTURE_ROADMAP.md).

---

## API Endpoint Summary

Base path `/api` (see [backend/docs/API.md](./backend/docs/API.md) for full details):

| Method | Endpoint | Tenant | Auth / Permission | Purpose |
|---|---|---|---|---|
| `GET` | `/api/health` | No | Public | Server & Master DB health check |
| `POST` | `/api/companies/register` | No | Public (rate-limited) | Provision a new tenant & dedicated DB |
| `GET` | `/api/tenant` | Yes | Public (tenant-scoped) | Resolve tenant metadata & branding by subdomain |
| `PATCH` | `/api/tenant/branding` | Yes | `branding.manage` | Owner-only update of branding (primaryColor, logo, logoUrl, copy) |
| `POST` | `/api/auth/login` | Yes | Public (rate-limited) | Issue tenant-bound JWT token |
| `GET` | `/api/auth/me` | Yes | Bearer JWT | Validate session & return user + RBAC permissions |
| `POST` | `/api/auth/password` | Yes | Bearer JWT (guesses rate-limited) | Change your own password; ends all other sessions |
| `GET` | `/api/users` | Yes | `users.read` | List users in current tenant DB |
| `POST` | `/api/users` | Yes | `users.create` | Create user in current tenant DB |
| `GET` | `/api/users/:id` | Yes | `users.read` | Fetch single user in current tenant DB |
| `PATCH` | `/api/users/:id` | Yes | `users.update` | Update user name, email, role, status, or password (not your own role, status or password) |
| `DELETE` | `/api/users/:id` | Yes | `users.delete` | Delete user in current tenant DB |
| `GET` | `/api/permissions` | Yes | `roles.read` | List every permission with a description |
| `GET` | `/api/roles` | Yes | `roles.read` | List tenant roles |
| `GET` | `/api/roles/:name` | Yes | `roles.read` | Fetch single role |
| `POST` | `/api/roles` | Yes | `roles.manage` | Create custom tenant role |
| `PATCH` | `/api/roles/:name` | Yes | `roles.manage` | Update custom role permissions |
| `DELETE` | `/api/roles/:name` | Yes | `roles.manage` | Delete unused custom role |
| `POST` | `/api/invitations` | Yes | `users.create` | Invite an email address with a role; returns the token once |
| `GET` | `/api/invitations` | Yes | `users.create` | List invitations |
| `DELETE` | `/api/invitations/:id` | Yes | `users.create` | Revoke an invitation |
| `POST` | `/api/invitations/accept` | Yes | Public (rate-limited) | Create your account from an invitation token |


## Documentation

- [Database Connection Manager](backend/docs/db-connection-manager.md): shared connection pool, tenant cache, tenant isolation
- [RBAC: roles and permissions](backend/docs/rbac.md): permissions, default and custom roles, invitations, safety rules
- [Database structure](backend/docs/DATABASE.md): master registry, users, roles and invitations collections
