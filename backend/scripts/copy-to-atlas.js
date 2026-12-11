'use strict';
/**
 * npm run db:copy -- [--apply]
 *
 * Copies the master database and every registered tenant database from
 * SOURCE_MONGO_URI (default: local mongodb://127.0.0.1:27017) to the MONGO_URI
 * in .env (e.g. your Atlas cluster).
 *
 * Safe by design:
 *  - Dry run by default; nothing is written without --apply.
 *  - Never overwrites or deletes: documents whose _id already exists in the
 *    target are skipped.
 *  - Refuses to run when source and target are the same server.
 *  - Only copies tenant databases named tenant_<slug> that the master lists.
 */
const { MongoClient } = require('mongoose').mongo;
const config = require('../src/config/env');
const { redactMongoUri, isLocalUri } = require('../src/utils/redactUri');
const { isValidTenantDbName } = require('../src/utils/tenantNaming');

const APPLY = process.argv.includes('--apply');
const SOURCE = process.env.SOURCE_MONGO_URI || 'mongodb://127.0.0.1:27017';
const TARGET = config.mongoUri;
const BATCH = 500;

async function copyCollection(srcDb, dstDb, name) {
  const src = srcDb.collection(name);
  const dst = dstDb.collection(name);
  let seen = 0;
  let inserted = 0;
  let batch = [];
  const flush = async () => {
    if (!batch.length) return;
    if (APPLY) {
      try {
        const r = await dst.insertMany(batch, { ordered: false });
        inserted += r.insertedCount;
      } catch (err) {
        if (err.code !== 11000 && !err.writeErrors) throw err;
        inserted += err.result?.insertedCount ?? err.insertedCount ?? 0; // duplicates skipped
      }
    }
    batch = [];
  };
  for await (const doc of src.find()) {
    seen += 1;
    batch.push(doc);
    if (batch.length >= BATCH) await flush();
  }
  await flush();

  const indexes = (await src.indexes()).filter((i) => i.name !== '_id_');
  if (APPLY) {
    for (const { key, name: idxName, unique, sparse, expireAfterSeconds, partialFilterExpression } of indexes) {
      const opts = { name: idxName };
      if (unique) opts.unique = true;
      if (sparse) opts.sparse = true;
      if (expireAfterSeconds !== undefined) opts.expireAfterSeconds = expireAfterSeconds;
      if (partialFilterExpression) opts.partialFilterExpression = partialFilterExpression;
      await dst.createIndex(key, opts);
    }
  }
  return { seen, inserted, indexes: indexes.length };
}

async function copyDatabase(srcClient, dstClient, dbName) {
  const srcDb = srcClient.db(dbName);
  const dstDb = dstClient.db(dbName);
  const cols = (await srcDb.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name).filter((n) => !n.startsWith('system.'));
  if (!cols.length) console.log(`  ${dbName}: (no collections)`);
  for (const name of cols) {
    const r = await copyCollection(srcDb, dstDb, name);
    const what = APPLY ? `${r.inserted} inserted, ${r.seen - r.inserted} already present` : `${r.seen} docs would be copied`;
    console.log(`  ${dbName}.${name}: ${what}, ${r.indexes} index(es)`);
  }
}

(async () => {
  console.log(`Source: ${redactMongoUri(SOURCE)}`);
  console.log(`Target: ${redactMongoUri(TARGET)}`);
  console.log(APPLY ? 'Mode:   APPLY (writing to target)\n' : 'Mode:   dry run (add --apply to write)\n');

  if (redactMongoUri(SOURCE) === redactMongoUri(TARGET) || (isLocalUri(SOURCE) && isLocalUri(TARGET))) {
    console.error('✖ Source and target are the same server. Set MONGO_URI in .env to your Atlas connection string first.');
    process.exit(1);
  }

  const src = new MongoClient(SOURCE, { serverSelectionTimeoutMS: 5000 });
  const dst = new MongoClient(TARGET, { serverSelectionTimeoutMS: 10000 });
  try {
    await Promise.all([src.connect(), dst.connect()]);
    const tenants = await src.db(config.masterDbName).collection(config.tenantsCollection)
      .find({}, { projection: { slug: 1, dbName: 1 } }).toArray();

    await copyDatabase(src, dst, config.masterDbName);
    for (const t of tenants) {
      if (!isValidTenantDbName(t.dbName)) {
        console.warn(`  ⚠ skipping ${t.slug}: invalid dbName`);
        continue;
      }
      await copyDatabase(src, dst, t.dbName);
    }
    console.log(APPLY ? '\n✔ Copy complete. Run: npm run db:check' : '\nDry run finished. Re-run with --apply to copy.');
  } catch (err) {
    console.error(`✖ ${err.message}`);
    process.exitCode = 1;
  } finally {
    await Promise.allSettled([src.close(), dst.close()]);
  }
})();
