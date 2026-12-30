'use strict';
const express = require('express');
const config = require('./config/env');
const routes = require('./routes');
const cors = require('./middleware/cors');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { usageTracking } = require('./middleware/usageTracking');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Only trust X-Forwarded-Host/Proto when explicitly behind a trusted proxy.
  app.set('trust proxy', config.trustProxy);
  app.use(cors);
  app.use(express.json({ limit: '100kb' }));
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', usageTracking, routes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
