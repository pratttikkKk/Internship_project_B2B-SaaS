'use strict';
const config = require('./config/env');
const { createApp } = require('./app');
const { connectMaster, disconnectMaster } = require('./db/masterConnection');
const { redactMongoUri } = require('./utils/redactUri');

async function start() {
  try {
    await connectMaster();
    console.log(`[mongo] connected to ${redactMongoUri(config.mongoUri)}, master database "${config.masterDbName}"`);
  } catch (err) {
    console.error(`[mongo] ${err.message}`);
    process.exit(1);
  }

  const server = createApp().listen(config.port, () => {
    console.log(`[http] TenantOS API listening on port ${config.port} (${config.nodeEnv})`);
    if (config.allowDevTenantHeader) console.warn('[http] DEV ONLY: X-Tenant-Slug header tenant selection is ENABLED');
  });

  const shutdown = (sig) => {
    console.log(`[http] ${sig} received, shutting down`);
    server.close(async () => {
      await disconnectMaster();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
