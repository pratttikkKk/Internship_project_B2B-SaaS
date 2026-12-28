# Engineering Improvements

Work beyond the literal weekly requirements, as found in the code on 2026-12-26. All of it is worth keeping.

**Need:** *Required* = a weekly requirement depends on it. *Supports* = protects a required feature. *Extra* = not asked for.

## Security

| Improvement | Why it exists | Need | Tests |
|---|---|---|---|
| Tenant-bound JWT and login | Week 2 isolation and the Mid-Project audit need an authenticated user | Required | `authRbac`, `userCrud` |
| Escalation rules: nobody grants, assigns or edits more than they hold | Without them an admin could make themselves owner | Supports (Week 3) | `authRbac`, `userCrud`, `reliability` |
| Password-version token revocation | A stolen token stops working after a password reset or deactivation | Supports | `userCrud`, `reliability` |
| Last-owner protection | A workspace without an owner cannot be managed any more | Supports | `userCrud` |
| Owner-only branding permission | Branding stays owner-only even with custom roles | Supports (Week 2) | `branding` |
| Failed-login limits per account and per IP ([loginThrottle.js](../backend/src/services/loginThrottle.js)) | Slows password guessing without blocking a whole office | Extra | `loginRateLimit` |
| Trusted proxy validation (`TRUST_PROXY`) | Clients could otherwise invent an IP per request and avoid the limits | Extra; needed behind a proxy | `loginRateLimit` |
| Change your own password, current one required | Members had no way to change it; a stolen session cannot take over the account | Extra | `changePassword` |
| Production configuration checks | The server refuses to start with a missing, short or development secret | Supports | `tenantMiddlewareHardening` |

## Reliability

| Improvement | Why it exists | Need | Tests |
|---|---|---|---|
| Concurrency locks ([ownerLock.js](../backend/src/services/ownerLock.js)) | Two simultaneous requests could remove the last owner, exceed the user limit, or assign a role being deleted | Supports | `userCrud`, `reliability` |
| User limit under simultaneous creation | `subscription.maxUsers` could be exceeded | Extra; useful for Week 4 plans | `reliability` |
| Database timeouts and a real health check | A frozen database left every request hanging while health said "connected" | Extra | `reliability` |
| 503 instead of 500 when the database is unreachable | Clients can tell a temporary fault from a bug | Extra | `tenantMiddlewareHardening`, `reliability` |
| Company registration with safe retry ([PROVISIONING.md](../backend/docs/PROVISIONING.md)) | Creates a tenant and its database without half-finished workspaces | Extra | `registration` |
| Seed keeps existing branding | Running the seed again replaced a customized logo | Supports (Week 2) | `reliability` |

## Performance

| Improvement | Why it exists | Need | Tests |
|---|---|---|---|
| One shared connection pool, cached tenant handles | Connections do not grow with the number of tenants | Required (Week 2) | `tenantConnectionManager` |
| Evicted handles leave Mongoose too | The cache limit did not actually free memory | Supports | `reliability` |

## Frontend

The frontend has no automated tests. These were checked by lint, build and by hand.

| Improvement | Why it exists | Need |
|---|---|---|
| Session expiry handling | An expired session left a broken page instead of the login form | Supports |
| Branding form connected to the API | Owners can change branding without a tool | Supports (Week 2) |
| Sample figures marked **DEMO DATA** | Invented revenue looked real | Supports (Week 4) |
| User management: roles, editing, paging, confirmation | The page did not offer what the API supports | Supports (Weeks 2 and 3) |
| `?tenant=` development links keep the tenant | Login through a link from the README failed | Supports (Week 1) |

## Known gaps

Three gaps found by the audit have been fixed since: the CI workflow has a backend test job, seeding refuses
a non-local database, and registration stores the built-in roles. These remain:

| Gap | Effect | Suggested fix |
|---|---|---|
| Companies registered before that fix still have no stored roles | Their role list is empty; permissions work through built-in defaults | A one-off data change, with separate approval |
| A registered company has no `subscription` | No user limit applies to it | Set a default plan in Week 4 |
| `test:unit` and `test:integration` miss 15 suites | `changePassword`, `customRoleAssignment`, the four `invitation*` suites, `loginRateLimit`, `permissionEngine`, `permissionLists`, `regressions`, `reliability`, `roleApi`, `rolePermissions`, `routeProtection` and `seedTarget` run only with `npm test`, which CI uses | Add them to the lists |
| `removeTenantConnection()` is used only by tests | It also leaves the handle in Mongoose, unlike eviction | Reuse the eviction code, or remove it |
| Login counters are kept in memory | They reset on restart and are not shared between servers | Shared store, only if several servers are used |

### Duplicated definitions

| What | Where | Risk |
|---|---|---|
| Permission and built-in role names | `role.model.js`, `Roles.jsx`, `Users.jsx` (role names only) | Identical today. All must change when Manager and Viewer are added. The backend decides, so a difference could only show wrong options. `permissionLists.test.js` fails if they differ |
| Password rule | `validators.js`, `passwordRules.js` | The backend still decides; only the message could differ |
| Sample tenant logos and colours | `seed.js`, `TenantAuthContext.jsx`, `tenantservice.js` | Fallback logo and portal links can go out of date |

The two rate limiters are not duplicates: one counts requests to registration and to accepting invitations, the other only failed logins.
