'use strict';
const express = require('express');
const config = require('./config/env');
const routes = require('./routes');
const cors = require('./middleware/cors');
const { notFound, errorHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // X-Forwarded-* headers count only when they come from an explicitly configured proxy (TRUST_PROXY).
  app.set('trust proxy', config.trustProxy);
  app.use(cors);
  app.use(express.json({ limit: '100kb' }));
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', routes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
