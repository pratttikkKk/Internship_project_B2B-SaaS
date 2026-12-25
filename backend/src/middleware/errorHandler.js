'use strict';
const AppError = require('../utils/AppError');
const config = require('../config/env');

// MongoDB driver error classes that mean "database unreachable", not "bad code or data".
const DB_UNAVAILABLE_ERRORS = new Set([
  'MongoServerSelectionError',
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoNotConnectedError',
]);

function notFound(req, res, next) {
  next(new AppError(404, 'ROUTE_NOT_FOUND', 'Route not found'));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred';
  let details;

  if (err instanceof AppError) {
    ({ status, code, message, details } = err);
  } else if (err.type === 'entity.parse.failed') {
    status = 400; code = 'INVALID_JSON'; message = 'Request body is not valid JSON';
  } else if (err.type === 'entity.too.large') {
    status = 413; code = 'PAYLOAD_TOO_LARGE'; message = 'Request body is too large';
  } else if (err.code === 11000) {
    status = 409; code = 'DUPLICATE'; message = 'A record with the same unique value already exists';
  } else if (DB_UNAVAILABLE_ERRORS.has(err.name)) {
    // Transient connectivity failure (master or tenant DB). Message stays generic:
    // driver messages can contain host names, so they are logged, never returned.
    status = 503; code = 'DATABASE_UNAVAILABLE'; message = 'The service is temporarily unavailable. Please try again.';
  } else if (err.name === 'ValidationError') {
    status = 400; code = 'VALIDATION_ERROR'; message = 'Validation failed';
    details = Object.values(err.errors || {}).map((e) => ({ field: e.path, message: e.message }));
  }

  if (status >= 500 && config.nodeEnv !== 'test') console.error('[error]', err);

  const body = { success: false, error: { code, message } };
  if (details) body.error.details = details;
  res.status(status).json(body);
}

module.exports = { notFound, errorHandler };
