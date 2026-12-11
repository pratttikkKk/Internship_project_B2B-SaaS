# API Reference

Base path `/api`. Every response looks like this:
- success: `{ "success": true, "data": ..., "meta"?: {...} }`
- error:   `{ "success": false, "error": { "code": "...", "message": "...", "details"?: [{field,message}] } }`

Tenant routes need a tenant, taken from the hostname `<slug>.<BASE_DOMAIN>`. In development, `<slug>.localhost`
or the `X-Tenant-Slug` header also work.

| Method | Path | Tenant | Description |
|---|---|---|---|
| GET | `/api/health` | no | `200 {status:"ok",database:"connected"}` or `503` |
| POST | `/api/companies/register` | no | Registers a company and provisions its database. Off unless `ALLOW_TENANT_PROVISIONING=true`. See [PROVISIONING.md](PROVISIONING.md) |
| GET | `/api/tenant` | yes | Safe info for the resolved tenant: id, name, slug, status, branding, companyDetails, subscription {plan,maxUsers} |
| GET | `/api/users?limit=50&skip=0` | yes | Lists the tenant's users. `limit` is 1–100 |
| POST | `/api/users` | yes | Creates a user. Body: `{ name (1–100), email, status? "active"|"inactive" }`. Any other field returns 400 |
| GET | `/api/users/:id` | yes | Gets one user by ObjectId. Returns 404 if the user is not in this tenant |

## Error codes
| Status | Code | Meaning |
|---|---|---|
| 400 | TENANT_REQUIRED | No tenant could be identified |
| 400 | TENANT_INVALID | Malformed slug |
| 404 | TENANT_NOT_FOUND | Unknown tenant |
| 403 | TENANT_INACTIVE | Tenant status is not `active` |
| 500 | TENANT_MISCONFIGURED | The master record has an invalid dbName |
| 400 | VALIDATION_ERROR / INVALID_ID / INVALID_JSON | Bad input |
| 409 | DUPLICATE | Email already exists in this tenant |
| 400 | SLUG_RESERVED | Registration: the slug is a reserved name |
| 409 | SLUG_TAKEN / TENANT_DB_NOT_EMPTY | Registration: the slug is taken, or its database already holds data |
| 500 | PROVISIONING_FAILED | Registration: a database step failed; safe to retry |
| 503 | PROVISIONING_DISABLED | Registration is turned off |
| 403 | USER_LIMIT_REACHED | The tenant has reached `subscription.maxUsers` |
| 404 | USER_NOT_FOUND / ROUTE_NOT_FOUND | Not found |
| 500 | INTERNAL_ERROR | Unexpected error (details are only logged on the server) |
