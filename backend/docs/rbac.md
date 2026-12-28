# Role-Based Access Control (RBAC)

Owners: Member 1 (role and permission database design, tenant-scoped role assignment, permission engine) and Member 2 (route protection, role lookup, invitations) · Week 3

Every workspace (tenant) has its own roles. A user holds **one role**, a role holds a list of **permissions**, and every protected API route names the permission it needs. Because roles live inside each tenant's own database (`tenant_<slug>`), one company's roles can never leak into another.

## Concepts

| Term | Meaning |
|---|---|
| Permission | One exact string such as `users.read`. The full list is `ALL_PERMISSIONS` in `src/models/role.model.js`. |
| Role | A named list of permissions, stored in the tenant's `roles` collection. |
| Built-in (system) role | `owner`, `admin`, `member`. Created for every workspace, `isSystem: true`, cannot be created, changed or deleted through the API. |
| Custom role | A role created by the workspace through `/api/roles`. Can be assigned to users of the same workspace only. |
| Assignment | The `role` field on a user document. It holds the role's name. |
| Invitation | An offer of one role to one email address, stored in the tenant's `invitations` collection until it is accepted or revoked. |
| Permission engine | The functions that answer "may this user do this?" (`src/services/permissionEngine.js`, `getRolePermissions` in the role model). |

## Permissions

| Permission | Allows |
|---|---|
| `users.read` | List and view users |
| `users.create` | Create users; send, list and revoke invitations |
| `users.update` | Edit users (name, email, status, role, password) |
| `users.delete` | Delete users |
| `roles.read` | List roles and permissions |
| `roles.manage` | Create, edit and delete custom roles |
| `branding.manage` | Change the workspace branding. **Owner-only**, see below. |

## Default roles

| Role | Permissions |
|---|---|
| `owner` | all seven, including `branding.manage` |
| `admin` | `users.read`, `users.create`, `users.update`, `users.delete`, `roles.read` |
| `member` | `users.read` |

Defaults are listed explicitly in `DEFAULT_ROLE_PERMISSIONS`, not as `[...ALL_PERMISSIONS]`. A permission added later therefore reaches owners only when someone adds it to the owner list on purpose.

The built-in roles are written to every new workspace by `ensureDefaultRoles(Role)` (called from tenant provisioning, and by `npm run db:seed`). It is idempotent and race-safe: it only inserts roles that are missing and never overwrites an existing document.

## Database design

Collection `roles` in each tenant database:

```js
{
  _id,
  name,        // lowercase, trimmed, 2-50 characters, unique within the tenant
  permissions, // [String], every value must be in ALL_PERMISSIONS
  isSystem,    // true for owner, admin, member
  createdAt, updatedAt
}
```

- Unique index on `name`; the schema is `strict: 'throw'`, so unknown fields are rejected.
- The model is created from a tenant connection: `getRoleModel(conn)`. There is no global Role model, so role queries cannot run against the master database by accident.
- `users.role` is a plain string: a built-in role name or the name of a custom role that exists in the same tenant.

## How a request is checked

```mermaid
sequenceDiagram
    participant C as Client
    participant T as tenantContext
    participant A as authenticate
    participant G as requirePermission
    participant H as Controller

    C->>T: request + subdomain
    T-->>A: req.tenant, req.db (tenant connection)
    A->>A: verify Bearer token, same tenant, user active, tokenVersion
    A->>A: permissions = getRolePermissions(Role, user.role)
    A-->>G: req.user = { id, name, email, role, permissions }
    G->>G: hasPermission(req.user.permissions, 'users.create')
    G-->>H: allowed
    G--xC: 403 FORBIDDEN (permission missing)
```

1. `tenantContext` resolves the workspace and attaches its database connection (`req.db`).
2. `authenticate` verifies the token, checks it belongs to this tenant, loads the user, and builds the effective permissions with `getRolePermissions`. A stored role document wins; if there is none, the built-in defaults apply; an unknown role has no permissions.
3. `requirePermission('...')` allows the request only if that exact permission is in `req.user.permissions`.

Permissions are read from the database on every request, so editing a custom role takes effect on the user's next request. No token refresh is needed.

Errors you may see:

| Status | Code | Meaning |
|---|---|---|
| 401 | `AUTH_REQUIRED` | No or malformed Bearer token |
| 401 | `AUTH_INVALID_USER` | User missing or inactive |
| 401 | `TOKEN_REVOKED` | Password changed, or user deactivated, since the token was issued |
| 403 | `TENANT_MISMATCH` | Token belongs to another workspace |
| 403 | `FORBIDDEN` | The required permission is missing |

## Permission engine functions

`src/services/permissionEngine.js` (pure functions, easy to test):

| Function | Result |
|---|---|
| `hasPermission(granted, required)` | `true` only on an exact match. Wildcards, prefixes and different casing never match. Bad input denies. |
| `hasAllPermissions(granted, required[])` | Every permission is granted (an empty list is trivially true) |
| `hasAnyPermission(granted, required[])` | At least one is granted (an empty list is false) |
| `missingPermissions(granted, required[])` | The permissions that are not granted, in order |
| `getEffectivePermissions(conn, roleName)` | Effective permissions of a role in one tenant |

## Custom roles

Routes (all require a resolved tenant and a valid login):

| Route | Permission |
|---|---|
| `GET /api/permissions` | `roles.read` |
| `GET /api/roles` | `roles.read` |
| `GET /api/roles/:name` | `roles.read` |
| `POST /api/roles` | `roles.manage` |
| `PATCH /api/roles/:name` | `roles.manage` |
| `DELETE /api/roles/:name` | `roles.manage` |

Assigning a role to a user happens through `POST /api/users` and `PATCH /api/users/:id` with `role: "<name>"`. The role is trimmed and lowercased, and it must exist in the tenant (otherwise `400 ROLE_NOT_FOUND`).

## Invitations

| Route | Access |
|---|---|
| `POST /api/invitations`, `GET /api/invitations`, `DELETE /api/invitations/:id` | `users.create` |
| `POST /api/invitations/accept` | Public: the token in the request body is the authorisation |

1. **Invite.** The token is 32 random bytes and is returned once. The database stores only its SHA-256 hash.
2. **Accept.** The token is looked up in the current tenant's database. The password is hashed, then the inviter is loaded
   again: they must be active, still hold `users.create`, and still be allowed to give the role. This is repeated after
   waiting for the locks.
3. **Claim.** Deleting the invitation is one atomic step and comes before the user is created, so a token never creates two
   users. If creating the user fails, the invitation is put back unchanged, unless the email already has an account.

Email and role always come from the invitation, never from the person accepting it.

## Safety rules

| Rule | Enforced by |
|---|---|
| **No privilege escalation.** You can grant a permission, or assign a role, only if you hold every permission involved. With the defaults, owners manage everyone and admins manage admins and members. | `assertCanGrantPermissions`, `assertCanActOnRole` ([roleAssignment.js](../src/services/roleAssignment.js)) |
| **Owner-only permissions** (`branding.manage`) can never be put in a custom role. | `403 PERMISSION_NOT_GRANTABLE` |
| **Built-in role names are reserved.** They cannot be created, changed or deleted. | `400 ROLE_RESERVED`, `403 SYSTEM_ROLE` |
| **Unknown permissions are rejected.** | `400 VALIDATION_ERROR` |
| **A role stronger than your own is out of reach.** You cannot change or delete a role with permissions you do not hold. | `assertCoversRole` |
| **Custom roles never reach owners.** Only built-in roles can create, change or delete an owner, whatever permissions a custom role has. | `assertCanActOnRole` |
| **A role that is still assigned, or offered in an open invitation, cannot be deleted.** Assigning, offering, changing and deleting a custom role take the same lock, so a role deleted at that moment is never assigned. | `409 ROLE_IN_USE`, `withRoleLock` |
| **An invitation gives no more than its inviter could give today.** | `410 INVITATION_INVALID` |
| **Removing a person ends their invitation.** Deleting a user, or changing their email, also deletes an open invitation to that email. | `endInvitation` |
| **Every route is protected or public on purpose.** A route added without a decision fails a test. | `tests/routeProtection.test.js` |
| **You cannot edit your own role's permissions**, nor change your own role or status, nor delete your own account. Your own password is changed with `POST /api/auth/password`. | `403 FORBIDDEN` |
| **A workspace always keeps one active owner.** | `409 LAST_OWNER` |
| **An unknown role cannot be assigned.** Without this check an unknown role would pass, because it has no permissions and "the actor holds all of nothing" is true. | `400 ROLE_NOT_FOUND` |
| **Tenant isolation.** Roles live in the tenant's own database; a custom role of tenant A does not exist in tenant B. | `getRoleModel(req.db)` |

## Adding a new permission (developer guide)

1. Add the string to `ALL_PERMISSIONS` and its wording to `PERMISSION_DESCRIPTIONS` in `role.model.js`.
2. If owners should have it, add it to the `owner` list in `DEFAULT_ROLE_PERMISSIONS`. Add it to `admin` or `member` only if they should too. If only owners may ever hold it, also add it to `OWNER_ONLY_PERMISSIONS`.
3. Guard the route: `requirePermission('your.permission')`, and add it to the table in `tests/routeProtection.test.js`.
4. Workspaces that already have stored built-in role documents keep their stored list. A stored document wins over the defaults, so existing workspaces need a data migration (see `scripts/grant-branding-permission.js` for an example).
5. Add tests.

## Tests

| File | Covers |
|---|---|
| `tests/permissionEngine.test.js` | Engine functions: exact match, all/any, missing, invalid input |
| `tests/rolePermissions.test.js` | Role schema rules, `ensureDefaultRoles` (idempotent, never overwrites, per tenant), permission lookup and fallback |
| `tests/customRoleAssignment.test.js` | Assigning custom roles, unknown or cross-tenant roles rejected, escalation blocked, delete while in use |
| `tests/authRbac.test.js` | Token handling and the `requirePermission` guard |
| `tests/userCrud.test.js` | User and role safety rules end to end |
| `tests/routeProtection.test.js` | Every route: required middleware, no session, another tenant's session, missing permission |
| `tests/roleApi.test.js` | Permission listing and single role lookup |
| `tests/invitations.test.js` | Creating, listing and revoking invitations |
| `tests/invitationAccept.test.js`, `tests/invitationRateLimit.test.js` | Accepting: single use, expiry, inviter checked again, user limit, failures, rate limit |
| `tests/invitationRoles.test.js` | Deleting an offered role, tenant isolation of the new routes |
| `tests/registration.test.js` | New workspaces get the built-in roles |

Run them with:

```bash
cd backend
npm test
```

Tests use an in-memory MongoDB, so no database setup is needed.

## Known limitations

- A user has exactly one role; there is no per-user extra permission.
- Permissions are exact strings; there are no wildcards or hierarchies.
- No email is sent and there is no acceptance page yet: the inviter passes the token on.
- If the server stops between claiming an invitation and creating the user, that invitation is lost and must be sent again.
- If creating the user fails at the very moment an invitation is revoked, the revoke can answer 404 and the invitation is put
  back. `GET /api/invitations` shows it, and it can be revoked again.
- Role names cannot be changed after creation (delete and create again, once no user holds the role).
