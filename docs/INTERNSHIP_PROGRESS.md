# Internship Progress

Audit date: 2026-12-26. Week 3 invitations and the test results updated 2026-12-28 on branch `feature/rbac-user-apis`.

- [Completed Week 1](#week-1-multi-tenant-architecture) and [completed Week 2](#week-2-data-isolation-and-branding-api) requirements
- [Supporting security and reliability improvements](#supporting-improvements)
- [Week 3](#week-3-rbac) and [Week 4](#week-4-billing-and-refinement): done early, or deferred
- [Demo-only screens](#demo-only-not-implemented), which do not count as completed

| Status | Meaning |
|---|---|
| COMPLETED | Implemented and verified |
| PARTIALLY COMPLETED | Something required is missing |
| NOT IMPLEMENTED | No implementation exists |
| NOT VERIFIED | Implemented, but without reliable verification |
| AHEAD OF SCHEDULE | Belongs to a later week, already implemented and verified |

## Summary

| Milestone | Result |
|---|---|
| Week 1: multi-tenant architecture | 6 of 6 completed |
| Week 2: data isolation and Branding API | 4 of 4 completed |
| Mid-Project Review | Both checks pass |
| Week 3: RBAC | 5 of 8 done ahead of schedule, 2 partial, 1 not implemented |
| Week 4: billing and refinement | 1 of 5 done ahead of schedule, 1 partial, 3 not implemented |

## How this was verified

| Check | Result |
|---|---|
| Full backend suite, current code | 628 passed, 0 failed, 2 skipped |
| Frontend lint and production build | Both pass |
| Live requests and browser | Run against a throwaway in-memory MongoDB, through the real Vite server |

The 2 skipped tests (`realMaster.test.js`) run only when `REAL_MASTER_URI` is set. The frontend has no automated tests; it was
checked by lint, build and by hand in a browser. Production DNS, HTTPS and a real reverse proxy have not been tested.

## Week 1: multi-tenant architecture

| Requirement | Status | Implementation | Evidence |
|---|---|---|---|
| Express wildcard subdomain resolution | COMPLETED | [tenantResolver.js](../backend/src/services/tenantResolver.js) accepts exactly `<slug>.<BASE_DOMAIN>`, and `<slug>.localhost` outside production | `hostResolution.test.js`; live: 4 subdomains returned their own tenant |
| Identify the tenant from the hostname | COMPLETED | Only the hostname decides in production. The `X-Tenant-Slug` header works in development only and cannot override a tenant hostname | `hostResolution.test.js`, `tenantMiddlewareHardening.test.js`; live: host A with header B gave 400 `TENANT_CONFLICT` |
| Master database maps subdomains to database details | COMPLETED | `tenantos_master.tenants` maps `slug` to `dbName`. It stores a database name, not a connection string, because all tenants share one cluster | `tenancy.test.js`; a read-only look at the local master database showed 4 tenants, each mapped to its own `tenant_<slug>` |
| Route requests to the correct database | COMPLETED | [tenantContext.js](../backend/src/middleware/tenantContext.js) sets `req.db` through [tenantConnectionManager.js](../backend/src/db/tenantConnectionManager.js) | `tenancy.test.js`, `tenantConnectionManager.test.js` |
| Reject unknown or invalid tenants | COMPLETED | Unknown 404, inactive 403, malformed, missing or nested 400, bad master record 500 | `tenancy.test.js`; live: unknown 404, nested 400, malformed 400 |
| Prevent cross-tenant database access | COMPLETED | One database per tenant, no global models, `dbName` must be `tenant_<slug>`, cached handles are tied to their slug | `tenancy.test.js`, `userCrud.test.js` |

**Remaining:** nothing required. If a tenant ever needs its own cluster, the registry needs a secret reference
(see [ARCHITECTURE.md](../backend/docs/ARCHITECTURE.md)).

## Week 2: data isolation and Branding API

| Requirement | Status | Implementation | Evidence |
|---|---|---|---|
| Tenant database middleware | COMPLETED | `tenantContext` runs on every tenant route in [routes/index.js](../backend/src/routes/index.js), before authentication | `tenantMiddlewareHardening.test.js` (46), `tenantConnectionManager.test.js` (22) |
| Tenant-specific CRUD | COMPLETED | Users: create, list, read, update, delete in [users.controller.js](../backend/src/controllers/users.controller.js), always on `req.db` | `userCrud.test.js` (51) |
| Cross-tenant security tests | COMPLETED | Another tenant's token, ids, roles and branding are all tried | `tenancy.test.js`, `userCrud.test.js`, `branding.test.js`, `changePassword.test.js` |
| Branding API | COMPLETED | Read with `GET /api/tenant`, change with `PATCH /api/tenant/branding`. Owner only; five validated fields: `primaryColor`, `logo`, `logoUrl`, `welcomeMessage`, `description` | `branding.test.js` (77) |

**Remaining:** nothing required. Users are the only tenant business data with a backend. Projects and Analytics are sample pages, hidden from the interface.

## Mid-Project Review

### Security audit: PASS

A valid Tenant A **owner** token was sent to Tenant B on all 12 protected endpoints that existed on 2026-12-26. Each one answered
**403 `TENANT_MISMATCH`**:

| Area | Requests refused |
|---|---|
| Auth | `GET /auth/me`, `POST /auth/password` |
| Users | `GET /users`, `POST /users`, `GET /users/:id`, `PATCH /users/:id`, `DELETE /users/:id` |
| Roles | `GET /roles`, `POST /roles`, `PATCH /roles/:name`, `DELETE /roles/:name` |
| Branding | `PATCH /tenant/branding` |

- **Controls:** the same token on Tenant A gave 200. No token on Tenant B gave 401. A Tenant B user id requested on Tenant A gave 404.
- **Tenant B's users, roles and branding were identical before and after.**
- **The middleware is what blocks it.** In a scratch copy with only the tenant check in
  [auth.js](../backend/src/middleware/auth.js) removed, 6 isolation tests failed. With it, all pass.

Since then `routeProtection.test.js` repeats this request for every protected endpoint, including the five added later.

To repeat: `cd backend && npm test -- tests/routeProtection.test.js tests/authRbac.test.js tests/userCrud.test.js tests/branding.test.js`

### Theme check: PASS

The same React app and entry script (`/src/main.jsx`) served every subdomain:

| Subdomain | Colour applied | Logo loaded | Heading |
|---|---|---|---|
| `acme.localhost` | `#2563eb` | `/logos/acme.svg` | Welcome to ACME Technologies |
| `globex.localhost` | `#7c3aed` | `/logos/globex.svg` | Welcome to Globex Solutions |
| `company-b.localhost` | `#dc2626` | `/logos/company-b.svg` | Welcome to Company B |

[TenantAuthContext.jsx](../frontend/src/context/TenantAuthContext.jsx) loads the branding from the API and sets CSS variables.
This used freshly seeded sample tenants. For a demo compare ACME with Globex: ACME and Company A have the same blue.
There is no automated test for the theme.

## Supporting improvements

Not weekly requirements, but they protect the ones above: login limits, ended sessions after a password change or
deactivation, last-owner protection, database timeouts with a clear 503, safe company registration, and a sample data
script that refuses a remote database. The full list is in [ENGINEERING_IMPROVEMENTS.md](ENGINEERING_IMPROVEMENTS.md).

## Week 3: RBAC

| Requirement | Status | What exists | What is missing |
|---|---|---|---|
| Permissions engine | AHEAD OF SCHEDULE | 7 permissions, stored per role and tenant, read on every request ([role.model.js](../backend/src/models/role.model.js), [auth.js](../backend/src/middleware/auth.js)) | |
| Admin, Manager and Viewer roles | PARTIALLY COMPLETED | Built-in roles are **owner, admin, member**. `member` can only read users, which is close to a Viewer | Manager and Viewer do not exist: assigning either gives 400 |
| Granular permissions | AHEAD OF SCHEDULE | Separate read, create, update and delete permissions for users; read and manage for roles; owner-only branding | |
| Express middleware guarding routes | AHEAD OF SCHEDULE | `requirePermission()` on all 15 user, role, permission, invitation and branding routes. `routeProtection.test.js` fails if a route is left unprotected | |
| Role Management UI | AHEAD OF SCHEDULE | [Roles.jsx](../frontend/src/pages/Roles.jsx) lists, creates, edits and deletes roles through the API | |
| Admins invite users | PARTIALLY COMPLETED | API to invite, list, revoke and accept. The token works once, expires after 72 hours, and only its hash is stored ([invitations.controller.js](../backend/src/controllers/invitations.controller.js)) | Sending the email, and the acceptance page in the frontend |
| Admins assign custom roles | AHEAD OF SCHEDULE | Admins can assign any role whose permissions they hold; a stronger one gives 403 | |
| Admins toggle feature flags | NOT IMPLEMENTED | | Everything |

Evidence: `authRbac.test.js`, `userCrud.test.js`, `reliability.test.js`, `routeProtection.test.js`, `roleApi.test.js`, and for
invitations `invitations.test.js`, `invitationAccept.test.js`, `invitationRateLimit.test.js` and `invitationRoles.test.js`. Live: a custom `viewer` role could read users (200)
but not create them (403), and lost access on its next request when the permission was removed.

**RBAC scope:** kept to the basics above. No new RBAC features are planned beyond the missing Week 3 requirements.
See [FUTURE_ROADMAP.md](FUTURE_ROADMAP.md).

## Week 4: billing and refinement

| Requirement | Status | What exists |
|---|---|---|
| Stripe integration | NOT IMPLEMENTED | No dependency, route or configuration |
| API usage tracking per tenant | NOT IMPLEMENTED | Rate limiters count attempts for security, not usage |
| Cron job to synchronize usage | NOT IMPLEMENTED | No scheduler or job |
| Dashboard refinement | PARTIALLY COMPLETED | User and role counts are real. Revenue and activity are sample data marked **DEMO DATA** |
| Hide navigation the user has no permission for | AHEAD OF SCHEDULE | [Sidebar.jsx](../frontend/src/components/Sidebar.jsx) hides Users and Roles; [ProtectedRoute.jsx](../frontend/src/components/ProtectedRoute.jsx) also blocks the address |

Live: a member did not see "Roles & RBAC" and got "Access Denied" at `/roles`. The other links are always shown because
no permission exists for them.

## Demo-only, not implemented

These have no backend and are **not completed features**:

| Part | In the interface |
|---|---|
| Projects page and the "Top Projects" card | Hidden. The code and the `/projects` route are kept |
| Analytics page | Hidden. The code and the `/analytics` route are kept |
| Dashboard revenue and recent activity | Visible, marked **DEMO DATA** |
| Notification and two-factor settings | Visible, marked **DEMO DATA** and cannot be changed |

## Current remaining tasks

1. Add the built-in Manager and Viewer roles (first missing Week 3 item).
2. Fix the small gaps listed under "Known gaps" in [ENGINEERING_IMPROVEMENTS.md](ENGINEERING_IMPROVEMENTS.md).
