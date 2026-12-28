# Database Structure

## `tenantos_master.tenants`
Written only by company registration, `PATCH /api/tenant/branding` and `npm run db:seed`.
```js
{
  _id, name, slug,            // slug: DNS label, e.g. "company-a"
  status,                     // "active" is required; anything else is rejected
  dbName,                     // must be exactly "tenant_<slug>" of this record; anything else is refused
  branding: { primaryColor, logo, logoUrl, welcomeMessage, description },  // all optional
  companyDetails: { industry, email, phone, address, website },
  subscription: { plan, maxUsers }
}
```
`npm run db:seed` creates `acme`, `globex`, `company-a` and `company-b`, each with its own `tenant_<slug>` database.
Registration adds `status: "provisioning" | "failed"` and a `provisioning` sub-document, and creates unique indexes on `slug` and `dbName` the first time it runs ([PROVISIONING.md](PROVISIONING.md)).

## Tenant database `tenant_<slug>`, collection `users`
```js
{ _id, name, email /* lowercased, unique within the tenant */, status: "active"|"inactive",
  role /* "owner", "admin", "member" (default) or a custom role in this tenant's roles collection */,
  passwordHash? /* scrypt, never returned */,
  tokenVersion? /* raised on every password change and deactivation, never returned */, createdAt, updatedAt }
```
Registration creates the tenant database with its `users` and `roles` collections and their unique indexes (`email`, `name`)
before it adds the owner.

## Tenant database `tenant_<slug>`, collection `roles`
```js
{ _id, name /* lowercase, 2-50 chars, unique within the tenant */,
  permissions: [String] /* each one from ALL_PERMISSIONS */,
  isSystem: Boolean /* true for the built-in roles owner, admin, member */,
  createdAt, updatedAt }
```
The built-in roles are created in every new workspace at registration (and by `npm run db:seed`) and are never
overwritten. A tenant without them uses the same built-in permissions. Custom roles are created through `/api/roles` and can
be assigned to users of the same tenant only. `branding.manage` is owner-only and can never be granted to a custom role.

## Tenant database `tenant_<slug>`, collection `invitations`
```js
{ _id /* SHA-256 of the lowercased email, so an email has at most one invitation */,
  email /* lowercased */, role /* the role the new user gets */,
  tokenHash /* SHA-256 of the token, never returned; the token itself is not stored */,
  invitedBy /* user id, checked again when the invitation is accepted */,
  expiresAt, createdAt, updatedAt }
```
A document exists only while the invitation waits: accepting or revoking deletes it. An expired one stays until it is
revoked or the email is invited again. The collection appears with the first invitation and needs no migration.

## Tenant database `tenant_<slug>`, collection `workspace_locks`
Holds short-lived documents while an active owner is removed, a user is added to a workspace with a user
limit, or a custom role is assigned, offered in an invitation, changed or deleted; it is normally empty.

## Test databases
`npm test` creates and drops its databases on an in-memory MongoDB that it starts itself.
