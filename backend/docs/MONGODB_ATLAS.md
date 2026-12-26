# Connecting TenantOS to MongoDB Atlas

The backend works with local MongoDB and with Atlas without any code changes. Only `MONGO_URI` changes.

## Requirements
| What | Why | Where to get it |
|---|---|---|
| MongoDB Atlas account (free) | Hosts the cloud database | https://cloud.mongodb.com |
| An Atlas cluster (M0 free tier is fine) | The database server | Created in Atlas, step 1 |
| A database user and password | The backend logs in with these | Atlas → Database Access |
| An IP access-list entry | Atlas blocks every IP that isn't listed | Atlas → Network Access |
| The `mongodb+srv://…` connection string | Goes into `MONGO_URI` | Atlas → Connect → Drivers |
| Node.js 20+ and `npm install` done in `backend/` | Runs the check and copy scripts | Already set up |
| Local MongoDB running | Only needed to copy your existing data | Already set up |

## 1. Create the cluster (in the Atlas website)
1. Sign in at https://cloud.mongodb.com and create a project, for example **TenantOS**.
2. **Create a cluster.** The free M0 tier is enough for development.
3. **Database Access → Add New Database User**: password authentication, with the
   *Read and write to any database* role. Tenant databases are created as `tenant_<slug>`, so the user
   needs access beyond a single database.
4. **Network Access → Add IP Address**: add your current IP. Avoid `0.0.0.0/0` (allow from anywhere).
5. **Connect → Drivers → Node.js**: copy the `mongodb+srv://...` connection string.

## 2. Configure the backend
Edit `backend/.env`. This file is git-ignored, so never put the password anywhere else:
```env
MONGO_URI=mongodb+srv://<db-user>:<db-password>@<cluster-host>/?retryWrites=true&w=majority&appName=TenantOS
MONGO_SERVER_SELECTION_TIMEOUT_MS=10000
```
If the password contains special characters such as `@ : / ? # %`, URL-encode them first, for example `@` → `%40`.

## 3. Check the connection
```bash
cd backend
npm run db:check
```
This command only reads. It connects, pings the cluster, and lists the registered tenants along with whether
each tenant database exists. The password is shown as `****` in its output.

## 4. Copy your existing local data (optional)
```bash
npm run db:copy              # dry run: shows what would be copied
npm run db:copy -- --apply   # copies it
```
This copies `tenantos_master` and every registered `tenant_<slug>` database, including their indexes,
from local MongoDB (`SOURCE_MONGO_URI`, default `mongodb://127.0.0.1:27017`) to `MONGO_URI`.
It never overwrites or deletes anything: records that already exist in Atlas are skipped, so it is safe to
run again. It refuses to run if the source and target are the same server.

## 5. Start the app
```bash
npm run dev
```
The startup log shows `[mongo] connected to mongodb+srv://<user>:****@<cluster-host> ...`.

## 6. When you deploy the backend
- Set `MONGO_URI` in the **hosting provider's environment variables** dashboard. Never commit it to git.
- **Allow the host's IP in Atlas Network Access.** Many hosts (Render, Railway, Vercel and others) don't have a
  fixed outbound IP:
  - If yours offers a static outbound IP, add only that.
  - Otherwise you may have to allow `0.0.0.0/0`. In that case, use a long random password and a database
    user that has access only to this project's databases.
- Also set `NODE_ENV=production`, `BASE_DOMAIN=<your domain>` and `CORS_ORIGINS=<your frontend URLs>`.
  The `X-Tenant-Slug` header is ignored in production, and tenants are resolved from the subdomain.

## Notes
- **Tests stay local.** `npm test` starts its own in-memory MongoDB, so it never creates test databases in Atlas.
- **Sample data stays local.** `npm run setup` and `npm run db:seed` refuse a `MONGO_URI` that is not local. To write the
  sample tenants to Atlas on purpose: `npm run db:seed -- --allow-remote`. Set `SEED_DEMO_PASSWORD` first, because the
  default demo password is public.
- **Switching back to local:** set `MONGO_URI=mongodb://127.0.0.1:27017`.
- **Troubleshooting:**
  - `bad auth` → wrong user name or password.
  - `querySrv ENOTFOUND` → wrong cluster host.
  - `Server selection timed out` → your IP isn't on the Network Access list.
