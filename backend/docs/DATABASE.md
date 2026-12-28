# Database Structure

## `tenantos_master.tenants` (existing, read-only for this service)
```js
{
  _id, name, slug,            // slug: DNS label, e.g. "company-a"
  status,                     // "active" is required; anything else is rejected
  dbName,                     // must be "tenant_<slug>"
  branding: { primaryColor },
  companyDetails: { industry, email, phone, address, website },
  subscription: { plan, maxUsers }
}
```
Current tenants are `company-a → tenant_company-a` and `company-b → tenant_company-b`.
Registration adds `status: "provisioning" | "failed"` and a `provisioning` sub-document, and creates unique indexes on `slug` and `dbName` the first time it runs ([PROVISIONING.md](PROVISIONING.md)).

## Tenant database `tenant_<slug>`, collection `users`
```js
{ _id, name, email /* lowercased, unique within the tenant */, status: "active"|"inactive",
  role: "owner"|"admin"|"member"|<custom role name> /* default "member"; a custom role must exist in the tenant's roles collection */ 
  passwordHash? /* scrypt, never returned */,
  tokenVersion? /* raised on every password change, never returned */, createdAt, updatedAt }
```
## Tenant database `tenant_<slug>`, collection `roles`
```js
{ _id, name /* lowercase, 2-50 chars, unique within the tenant */,
  permissions: [String] /* each one from ALL_PERMISSIONS */,
  isSystem: Boolean /* true for the built-in roles owner, admin, member */,
  createdAt, updatedAt }
```
The built-in roles are created in every new workspace at registration (and by `npm run db:seed`) and are never
overwritten. Custom roles are created through `/api/roles` and can be assigned to users of the same tenant only.
`branding.manage` is owner-only and can never be granted to a custom role.

MongoDB creates a tenant database when the first user is inserted. The service creates the unique `email`
index in each tenant database.

`workspace_locks` holds one short-lived document while an active owner is being removed; it is normally empty.

## Test databases
`tenantos_test_master` and `tenant_test-*` are created and dropped by `npm test`.
