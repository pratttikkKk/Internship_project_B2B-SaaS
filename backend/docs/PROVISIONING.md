# Company Registration and Tenant Provisioning

`POST /api/companies/register` creates a new company (tenant): a registry record in `tenantos_master` and
its own database `tenant_<slug>` on the same cluster that `MONGO_URI` points to, which can be local
MongoDB or Atlas.

> **Disabled by default.** While `ALLOW_TENANT_PROVISIONING` is not `true`, the endpoint returns
> `503 PROVISIONING_DISABLED` before validating anything or touching the database.

## Request
```http
POST /api/companies/register
Content-Type: application/json

{
  "companyName": "Acme Technologies",
  "slug": "acme",
  "adminName": "John Smith",
  "adminEmail": "admin@acme.com",
  "password": "StrongPassword123!"
}
```
| Field | Rule |
|---|---|
| `companyName` | 2–100 characters |
| `slug` | Trimmed and lowercased, then 3–40 characters of `a-z 0-9 -`. It must start and end with a letter or digit and can't contain `--`. Reserved names (`www`, `api`, `admin`, `login`, …; see `RESERVED_SLUGS` in `src/utils/tenantNaming.js`) are refused. |
| `adminName` | 1–100 characters |
| `adminEmail` | A valid email; stored lowercased |
| `password` | 12–128 characters, with at least 3 of: lowercase, uppercase, digit, symbol |

Any other field (for example `dbName` or `mongoUri`) is rejected with 400. The database name is always
generated on the server as `tenant_<slug>`.

## Responses
**201 Created**
```json
{
  "success": true,
  "data": {
    "tenant": { "id": "…", "name": "Acme Technologies", "slug": "acme", "status": "active" },
    "owner":  { "id": "…", "name": "John Smith", "email": "admin@acme.com", "role": "owner", "status": "active", "createdAt": "…", "updatedAt": "…" }
  }
}
```
| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing or invalid fields, or a field that isn't allowed (`error.details` lists them) |
| 400 | `SLUG_RESERVED` | The slug is a reserved name |
| 409 | `SLUG_TAKEN` | The slug is already registered, or another registration for it is in progress |
| 409 | `TENANT_DB_NOT_EMPTY` | `tenant_<slug>` already holds data. It is left untouched and needs an administrator to review it. |
| 500 | `PROVISIONING_FAILED` | A database step failed. Nothing usable is left behind, and the request can be retried. |
| 503 | `PROVISIONING_DISABLED` | `ALLOW_TENANT_PROVISIONING` is not `true` |

The response never contains the database name, the password or its hash.

## Registry record (`tenantos_master.tenants`)
The service uses the existing registry shape, and `companyName` is stored as `name`:
```js
{ name, slug, dbName: "tenant_<slug>", status: "provisioning" | "active" | "failed",
  branding: {},
  provisioning: { attemptId?, startedAt, completedAt?, failedAt?, failureCode? },
  createdAt, updatedAt }
```
Unique indexes `slug_unique` and `dbName_unique` are created the first time provisioning runs.
The registry never contains users, passwords or connection strings.

## Provisioning lifecycle
```
claim slug ──▶ check tenant DB is empty ──▶ create users, roles + indexes ──▶ create owner ──▶ status: active
 (insert, status          (an existing DB is never                                 (scrypt hash,
  "provisioning",          reused, changed or dropped)                              role "owner")
  attemptId)
        any failure ──▶ drop only the collections this attempt created ──▶ status: failed
```
1. **Claim.** Insert the registry record with `status: "provisioning"` and a random `attemptId`. The
   unique index on `slug` means that when several requests race, exactly one wins and the others get
   `409 SLUG_TAKEN`. A record that is `failed`, or `provisioning` for longer than `PROVISIONING_STALE_MS`
   (default 15 minutes), can be taken over atomically by a new attempt.
2. **Empty check.** If `tenant_<slug>` already has collections, provisioning stops with `409` and the
   database isn't touched.
3. **Initialise.** Create the `users` and `roles` collections explicitly, so the database exists in Atlas, with their
   indexes (unique `email`, unique role `name`), and store the built-in `owner`, `admin` and `member` roles.
   Companies registered before this was added have no stored roles; their users get the same built-in permissions.
4. **Owner.** Create the first user in the tenant database with `role: "owner"` and an scrypt
   `passwordHash` (`src/utils/password.js`, built into Node).
5. **Activate.** Set `status: "active"`, but only if this attempt still holds the claim.

Until step 5, the tenant resolver rejects the tenant (`403 TENANT_INACTIVE`), so a half-built workspace
can never be used.

### Failure recovery
- **No multi-document transactions.** These aren't available on every deployment, so the `attemptId`
  claim guards each step instead.
- **What a failed attempt cleans up.** While it still holds the claim, a failed attempt drops the
  collections in a database it found empty at the start. Only it can write there, so those collections
  belong to it. It then marks the record `failed` with a `failureCode`.
  - It never drops a database.
  - It never touches a database that wasn't empty at the start.
  - It never touches a record that another attempt has claimed.
- **If the cleanup itself fails** (for example the cluster is unreachable), the record stays
  `provisioning` and can be reclaimed once it's stale. If leftover collections remain, the next attempt
  stops with `TENANT_DB_NOT_EMPTY` for an administrator to review.
- **Retries** don't create duplicate owners. Each attempt starts from an empty database, and `email` is
  unique within a tenant.

## Configuration
| Variable | Default | Purpose |
|---|---|---|
| `ALLOW_TENANT_PROVISIONING` | `false` | Must be exactly `true` to enable registration |
| `PROVISIONING_STALE_MS` | `900000` | Age after which a stuck `provisioning` record can be reclaimed |

## Enabling provisioning on Atlas (only once it's authorised)
1. The Atlas database user needs `readWrite` on `tenantos_master` and on the new `tenant_*` databases
   (for example *Read and write to any database*). That covers inserts, `createIndex`, `createCollection`
   and `dropCollection`. `dropDatabase` isn't needed.
2. Check the connection: `npm run db:check`.
3. Set `ALLOW_TENANT_PROVISIONING=true` in `backend/.env` (or in the host's environment settings), then
   restart the backend.
4. Register one test company. Check that `tenantos_master.tenants` shows it as `active` and that
   `tenant_<slug>.users` contains one owner.
5. Before exposing the endpoint publicly, add bot protection. Attempts are already limited per IP
   (`RATE_LIMIT_REGISTER_MAX`, 5 per 15 minutes).

## Tests
- `tests/registration.test.js` runs with provisioning enabled against local throwaway databases. It
  refuses to start if `MONGO_URI` isn't local.
- `tests/registrationDisabled.test.js` runs with the default (disabled) setting and confirms that nothing
  is written.
