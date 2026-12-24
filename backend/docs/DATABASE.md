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
  role: "owner"|"admin"|"member" /* default "member" */, passwordHash? /* scrypt, never returned */,
  tokenVersion? /* raised on every password change, never returned */, createdAt, updatedAt }
```
MongoDB creates a tenant database when the first user is inserted. The service creates the unique `email`
index in each tenant database.

`workspace_locks` holds one short-lived document while an active owner is being removed; it is normally empty.

## Test databases
`tenantos_test_master` and `tenant_test-*` are created and dropped by `npm test`.
