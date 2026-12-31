# API Reference

Base path `/api`. Every response looks like this:
- success: `{ "success": true, "data": ..., "meta"?: {...} }`
- error:   `{ "success": false, "error": { "code": "...", "message": "...", "details"?: [{field,message}] } }`

Tenant routes need a tenant, taken from the hostname `<slug>.<BASE_DOMAIN>`. In development, `<slug>.localhost`
or the `X-Tenant-Slug` header (when `ALLOW_DEV_TENANT_HEADER=true`) also work.

| Method | Path | Tenant | Auth / Permission | Description |
|---|---|---|---|---|
| GET | `/api/health` | no | Public | Pings the database: `200 {status:"ok",database:"connected"}`, or `503` if it does not answer within 2 seconds |
| POST | `/api/companies/register` | no | Public (rate-limited) | Registers a company and provisions its database (`ALLOW_TENANT_PROVISIONING=true`) |
| GET | `/api/tenant` | yes | Public (tenant-scoped) | What the login page needs: `{ id, name, slug, status, branding }`. The plan and company details are only in `/api/auth/me` |
| PATCH | `/api/tenant/branding` | yes | Bearer + `branding.manage` | Owner-only update of `branding` (`primaryColor`, `logo`, `logoUrl`, `welcomeMessage`, `description`) |
| POST | `/api/auth/login` | yes | Public (failed logins limited) | Authenticates user with `{ email, password }` and issues tenant-bound JWT |
| GET | `/api/auth/me` | yes | Bearer JWT | Returns `{ id, name, email, role, permissions, workspace }` for the authenticated user. `workspace` is `{ subscription: { plan, maxUsers }, companyDetails }`; `subscription` is missing when the workspace has no plan |
| POST | `/api/auth/password` | yes | Bearer JWT (no permission needed; wrong guesses limited) | Changes the caller's own password `{ currentPassword, newPassword }`. Ends all their sessions and returns a new `{ token }` for this one |
| GET | `/api/users?limit=50&skip=0` | yes | Bearer + `users.read` | Lists the tenant's users (`limit` 1–100) |
| POST | `/api/users` | yes | Bearer + `users.create` | Creates a user `{ name, email, password, role?, status? }` in the tenant's DB. `role` is `owner`, `admin`, `member` or a custom role of this tenant |
| GET | `/api/users/:id` | yes | Bearer + `users.read` | Gets one user by ObjectId in the tenant's DB |
| PATCH | `/api/users/:id` | yes | Bearer + `users.update` | Updates user fields (`name`, `email`, `role`, `status`, `password`) with owner-lock & escalation checks. Your own role, status and password are refused with 403; use `/api/auth/password` for your password |
| DELETE | `/api/users/:id` | yes | Bearer + `users.delete` | Deletes a user in the tenant's DB (cannot delete self or last active owner) |
| GET | `/api/permissions` | yes | Bearer + `roles.read` | Lists every permission: `[{ name, description, ownerOnly }]` |
| GET | `/api/roles` | yes | Bearer + `roles.read` | Lists tenant-scoped roles |
| GET | `/api/roles/:name` | yes | Bearer + `roles.read` | Gets one role. A built-in role without a stored document returns its default permissions |
| POST | `/api/roles` | yes | Bearer + `roles.manage` | Creates a custom tenant role `{ name, permissions }` |
| PATCH | `/api/roles/:name` | yes | Bearer + `roles.manage` | Updates permissions `{ permissions }` on a custom role |
| DELETE | `/api/roles/:name` | yes | Bearer + `roles.manage` | Deletes a custom role that no user holds and no open invitation offers |
| POST | `/api/invitations` | yes | Bearer + `users.create` | Invites `{ email, role? }` (default `member`). Returns `{ invitation, token }`; the token is shown only here |
| GET | `/api/invitations` | yes | Bearer + `users.create` | Lists invitations, each with `expired: true/false` |
| DELETE | `/api/invitations/:id` | yes | Bearer + `users.create` | Revokes an invitation. Returns `{ id }` |
| POST | `/api/invitations/accept` | yes | Public (rate-limited) | Creates the invited user from `{ token, name, password }` and returns it. No login token: sign in afterwards |

## Error codes
| Status | Code | Meaning |
|---|---|---|
| 400 | TENANT_REQUIRED | No tenant could be identified: bare or foreign host, or nested subdomain |
| 400 | TENANT_INVALID | Malformed slug |
| 400 | TENANT_CONFLICT | Development only: `X-Tenant-Slug` names another tenant than the hostname |
| 404 | TENANT_NOT_FOUND | Unknown tenant |
| 403 | TENANT_INACTIVE | Tenant status is not `active` |
| 401 | AUTH_REQUIRED / INVALID_TOKEN / TOKEN_EXPIRED / INVALID_CREDENTIALS | Missing, invalid, or expired authentication |
| 400 | WRONG_PASSWORD | The current password sent to `/api/auth/password` is incorrect. Deliberately not a 401: the session is still valid |
| 401 | AUTH_INVALID_USER | The token's user no longer exists or is not active |
| 401 | TOKEN_REVOKED | The user's password was changed, or the user was deactivated, after this token was issued; sign in again |
| 403 | TENANT_MISMATCH / FORBIDDEN | Token belongs to another tenant or user lacks required permission |
| 429 | RATE_LIMITED | Too many failed logins, registration attempts or attempts to accept an invitation; wait `Retry-After` seconds |
| 500 | TENANT_MISCONFIGURED | The master record's dbName is not this tenant's own `tenant_<slug>` |
| 500 | TENANT_CONTEXT_MISSING / AUTH_MISCONFIGURED | Server setup error: a route without tenant middleware, or no `JWT_SECRET` |
| 400 | VALIDATION_ERROR / INVALID_ID / INVALID_JSON / BAD_REQUEST | Bad input; BAD_REQUEST is a malformed URL or request |
| 415 | UNSUPPORTED_MEDIA_TYPE | Unknown charset or content encoding |
| 409 | DUPLICATE | Email or role name already exists in this tenant |
| 409 | INVITATION_EXISTS | This email already has an open invitation; revoke it first to send a new one |
| 404 | INVITATION_NOT_FOUND | Unknown, used, revoked or another tenant's invitation. The answer never says which |
| 410 | INVITATION_EXPIRED | The invitation is older than `INVITATION_TTL_HOURS` |
| 410 | INVITATION_INVALID | The inviter left, was deactivated or may no longer give this role, or the role was deleted |
| 409 | LAST_OWNER | The change would leave the workspace without an active owner |
| 409 | USER_CHANGED / OWNER_CHANGE_IN_PROGRESS | Someone else is changing the same user or another owner; safe to retry |
| 409 | USER_CREATION_IN_PROGRESS / ROLE_CHANGE_IN_PROGRESS | Another user or role change is being saved; safe to retry |
| 400 | ROLE_NOT_FOUND | A user or invitation was given a role that does not exist in this workspace |
| 400 | ROLE_RESERVED | The role name is a built-in one |
| 403 | SYSTEM_ROLE | Built-in and system roles cannot be changed or deleted |
| 403 | PERMISSION_NOT_GRANTABLE | `branding.manage` belongs to the owner role only |
| 409 | ROLE_IN_USE | The role is still assigned to users or offered in an open invitation |
| 503 | DATABASE_UNAVAILABLE | The database is unreachable or did not answer in time |
| 400 | SLUG_RESERVED | Registration: the slug is a reserved name |
| 409 | SLUG_TAKEN / TENANT_DB_NOT_EMPTY | Registration: the slug is taken, or its database already holds data |
| 500 | PROVISIONING_FAILED | Registration: a database step failed; safe to retry |
| 503 | PROVISIONING_DISABLED | Registration is turned off |
| 403 | USER_LIMIT_REACHED | The tenant has reached `subscription.maxUsers` |
| 404 | USER_NOT_FOUND / ROLE_NOT_FOUND / ROUTE_NOT_FOUND | Not found |
| 500 | INTERNAL_ERROR | Unexpected error (details are only logged on the server) |

## Login limits
Only failed logins count, within `RATE_LIMIT_WINDOW_MS` (15 minutes) of the first failure:
- `RATE_LIMIT_LOGIN_MAX` (10) for one account: company + email + client IP. A successful login clears it.
- `RATE_LIMIT_LOGIN_IP_MAX` (100) for one client IP over all companies and emails. A success does not clear it.

A wrong current password at `/api/auth/password` counts as a failed login of that account.

Counters are kept in memory: a restart clears them, and each server process has its own.

Unknown emails, inactive users and wrong passwords get the same answer after the same amount of work.

## Invitations
No email is sent. The caller passes the token on, and the invited person sends it back in the request body. A link for them
should carry it after `#`, so that it never reaches a server log.

- An invitation can be accepted once, for `INVITATION_TTL_HOURS` (72). An email can have one open invitation at a time;
  an expired one is replaced.
- You can only offer a role whose permissions you hold, and only revoke an invitation for such a role.
- Accepting checks the inviter again: if they could not send this invitation today, it is refused.
- Deleting a user, or changing their email, also ends an open invitation to that email.
- A full workspace (`subscription.maxUsers`) can neither send nor accept invitations. A refused invitation stays open.
- `RATE_LIMIT_INVITE_ACCEPT_MAX` (20) limits attempts per client IP within `RATE_LIMIT_WINDOW_MS`, over all companies and
  including successful ones.

## Custom roles
A user may hold a built-in role or a custom role of the same tenant. You can only assign, change or delete a role
whose permissions you hold yourself, and users with a custom role can never manage owners.
