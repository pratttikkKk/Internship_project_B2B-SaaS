# API Reference

Base path `/api`. Every response looks like this:
- success: `{ "success": true, "data": ..., "meta"?: {...} }`
- error:   `{ "success": false, "error": { "code": "...", "message": "...", "details"?: [{field,message}] } }`

Tenant routes need a tenant, taken from the hostname `<slug>.<BASE_DOMAIN>`. In development, `<slug>.localhost`
or the `X-Tenant-Slug` header (when `ALLOW_DEV_TENANT_HEADER=true`) also work.

| Method | Path | Tenant | Auth / Permission | Description |
|---|---|---|---|---|
| GET | `/api/health` | no | Public | `200 {status:"ok",database:"connected"}` or `503` |
| POST | `/api/companies/register` | no | Public (rate-limited) | Registers a company and provisions its database (`ALLOW_TENANT_PROVISIONING=true`) |
| GET | `/api/tenant` | yes | Public (tenant-scoped) | Safe metadata for resolved tenant: id, name, slug, status, branding, companyDetails, subscription |
| PATCH | `/api/tenant/branding` | yes | Bearer + `branding.manage` | Owner-only update of `branding` (`primaryColor`, `logo`, `logoUrl`, `welcomeMessage`, `description`) |
| POST | `/api/auth/login` | yes | Public (rate-limited) | Authenticates user with `{ email, password }` and issues tenant-bound JWT |
| GET | `/api/auth/me` | yes | Bearer JWT | Returns `{ id, name, email, role, permissions }` for the authenticated user |
| GET | `/api/users?limit=50&skip=0` | yes | Bearer + `users.read` | Lists the tenant's users (`limit` 1–100) |
| POST | `/api/users` | yes | Bearer + `users.create` | Creates a user `{ name, email, password, role?, status? }` in the tenant's DB |
| GET | `/api/users/:id` | yes | Bearer + `users.read` | Gets one user by ObjectId in the tenant's DB |
| PATCH | `/api/users/:id` | yes | Bearer + `users.update` | Updates user fields (`name`, `role`, `status`, `password`) with owner-lock & escalation checks |
| DELETE | `/api/users/:id` | yes | Bearer + `users.delete` | Deletes a user in the tenant's DB (cannot delete self or last active owner) |
| GET | `/api/roles` | yes | Bearer + `roles.read` | Lists tenant-scoped roles |
| POST | `/api/roles` | yes | Bearer + `roles.manage` | Creates a custom tenant role `{ name, permissions }` |
| PATCH | `/api/roles/:name` | yes | Bearer + `roles.manage` | Updates permissions `{ permissions }` on a custom role |
| DELETE | `/api/roles/:name` | yes | Bearer + `roles.manage` | Deletes an unused custom role |

| GET | `/api/usage?from=&to=` | yes | Bearer + `usage.read` | Request totals for the range (default: current month, UTC): total, success, clientErrors, serverErrors, avgDurationMs |
| GET | `/api/usage/daily?from=&to=` | yes | Bearer + `usage.read` | Requests and errors per UTC day |
| GET | `/api/usage/endpoints?from=&to=&limit=` | yes | Bearer + `usage.read` | Most used endpoints (method and route pattern), busiest first |

## Error codes
| Status | Code | Meaning |
|---|---|---|
| 400 | TENANT_REQUIRED | No tenant could be identified |
| 400 | TENANT_INVALID | Malformed slug or nested subdomain |
| 404 | TENANT_NOT_FOUND | Unknown tenant |
| 403 | TENANT_INACTIVE | Tenant status is not `active` |
| 401 | AUTH_REQUIRED / INVALID_TOKEN / TOKEN_EXPIRED / INVALID_CREDENTIALS | Missing, invalid, or expired authentication |
| 401 | TOKEN_REVOKED | The user's password was changed after this token was issued; sign in again |
| 403 | TENANT_MISMATCH / FORBIDDEN | Token belongs to another tenant or user lacks required permission |
| 429 | RATE_LIMITED | Too many login or registration attempts |
| 500 | TENANT_MISCONFIGURED | The master record has an invalid dbName |
| 400 | VALIDATION_ERROR / INVALID_ID / INVALID_JSON | Bad input |
| 409 | DUPLICATE | Email or role name already exists in this tenant |
| 409 | LAST_OWNER | The change would leave the workspace without an active owner |
| 409 | USER_CHANGED / OWNER_CHANGE_IN_PROGRESS | Someone else is changing the same user or another owner; safe to retry |
| 400 | SLUG_RESERVED | Registration: the slug is a reserved name |
| 409 | SLUG_TAKEN / TENANT_DB_NOT_EMPTY | Registration: the slug is taken, or its database already holds data |
| 500 | PROVISIONING_FAILED | Registration: a database step failed; safe to retry |
| 503 | PROVISIONING_DISABLED | Registration is turned off |
| 403 | USER_LIMIT_REACHED | The tenant has reached `subscription.maxUsers` |
| 404 | USER_NOT_FOUND / ROLE_NOT_FOUND / ROUTE_NOT_FOUND | Not found |
| 500 | INTERNAL_ERROR | Unexpected error (details are only logged on the server) |
