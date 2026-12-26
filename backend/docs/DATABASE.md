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
  role /* "owner", "admin", "member" (default) or a custom role of this tenant */, passwordHash? /* scrypt, never returned */,
  tokenVersion? /* raised on every password change and deactivation, never returned */, createdAt, updatedAt }
```
Registration creates the tenant database with its `users` and `roles` collections and their unique indexes (`email`, `name`)
before it adds the owner.

Collection `roles`: `{ _id, name /* unique */, permissions: [string], isSystem, createdAt, updatedAt }`. Registration and
seeding store the built-in roles with `isSystem: true`. A tenant without them uses the same built-in permissions.

`workspace_locks` holds short-lived documents while an active owner is removed, a user is added to a workspace with a user
limit, or a custom role is assigned, changed or deleted; it is normally empty.

## Test databases
`npm test` creates and drops its databases on an in-memory MongoDB that it starts itself.
