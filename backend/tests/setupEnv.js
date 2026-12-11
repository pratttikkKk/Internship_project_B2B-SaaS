// Runs before any module loads so src/config/env.js sees test settings.
process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017';
process.env.MASTER_DB_NAME = 'tenantos_test_master';
process.env.ALLOW_DEV_TENANT_HEADER = 'true';
process.env.BASE_DOMAIN = 'tenantos.test';
process.env.CORS_ORIGINS = 'http://company-a.localhost:5173';
process.env.CORS_ALLOW_LOCALHOST_TENANTS = 'true';
process.env.FRONTEND_DEV_PORT = '5173';
process.env.ALLOW_TENANT_PROVISIONING = 'false';
