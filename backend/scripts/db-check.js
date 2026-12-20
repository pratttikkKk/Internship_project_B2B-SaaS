'use strict';
/**
 * npm run db:check
 * Verifies the MONGO_URI in .env: connects, pings, and lists the registered
 * tenants with whether each tenant database exists. Read-only.
 */
const config = require('../src/config/env');
const { connectMaster, getMasterConnection, getTenantsCollection, disconnectMaster } = require('../src/db/masterConnection');
const { redactMongoUri } = require('../src/utils/redactUri');

(async () => {
  console.log(`Connecting to ${redactMongoUri(config.mongoUri)} ...`);
  try {
    await connectMaster();
    const conn = getMasterConnection();
    await conn.db.admin().ping();
    console.log(`✔ Connected. Master database: ${config.masterDbName}`);

    const dbs = new Set((await conn.db.admin().listDatabases({ nameOnly: true })).databases.map((d) => d.name));
    const tenants = await getTenantsCollection().find({}, { projection: { slug: 1, status: 1, dbName: 1 } }).toArray();
    if (!tenants.length) console.log('⚠ No tenants registered in the master database yet.');
    for (const t of tenants) {
      console.log(`  - ${t.slug} (${t.status}) → ${t.dbName} ${dbs.has(t.dbName) ? '✔ exists' : '(will be created on first write)'}`);
    }
  } catch (err) {
    console.error(`✖ ${err.message}`);
    if (/auth/i.test(err.message)) console.error('  Check the database user name and password in MONGO_URI.');
    if (/ENOTFOUND|querySrv/i.test(err.message)) console.error('  Check the cluster host in MONGO_URI.');
    if (/Server selection timed out|ECONNREFUSED/i.test(err.message)) console.error('  Is MongoDB running? For Atlas: is your IP allowed under Network Access?');
    process.exitCode = 1;
  } finally {
    await disconnectMaster().catch(() => {});
  }
})();
