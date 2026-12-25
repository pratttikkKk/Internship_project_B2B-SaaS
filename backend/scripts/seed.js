'use strict';
/**
 * npm run db:seed
 * Idempotently seeds sample active tenants in the master registry (`tenantos_master.tenants`)
 * and creates their isolated tenant databases (`tenant_<slug>`) with default roles and users.
 * Safe to run multiple times; existing records are never overwritten.
 */
const config = require('../src/config/env');
const {
  connectMaster,
  getTenantsCollection,
  disconnectMaster,
} = require('../src/db/masterConnection');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUserModel } = require('../src/models/user.model');
const { getRoleModel, DEFAULT_ROLE_PERMISSIONS } = require('../src/models/role.model');
const { hashPassword } = require('../src/utils/password');
const { tenantDbNameFor } = require('../src/utils/tenantNaming');

const SEED_TENANTS = [
  {
    name: 'ACME Technologies',
    slug: 'acme',
    status: 'active',
    branding: {
      logo: 'ACME',
      logoUrl: '/logos/acme.svg',
      primaryColor: '#2563eb',
      welcomeMessage: 'Welcome to ACME Technologies',
      description: 'Sign in to access your workspace',
    },
    companyDetails: {
      industry: 'Enterprise Cloud',
      email: 'support@acme.com',
      website: 'https://acme.localhost:5173',
    },
    subscription: { plan: 'enterprise', maxUsers: 300 },
    users: [
      { name: 'Rahul Sharma', email: 'admin@acme.com', role: 'owner', status: 'active' },
      { name: 'Arjun Kumar', email: 'arjun@acme.com', role: 'admin', status: 'active' },
      { name: 'Meera Nair', email: 'meera@acme.com', role: 'member', status: 'active' },
    ],
  },
  {
    name: 'Globex Solutions',
    slug: 'globex',
    status: 'active',
    branding: {
      logo: 'GLOBEX',
      logoUrl: '/logos/globex.svg',
      primaryColor: '#7c3aed',
      welcomeMessage: 'Welcome to Globex Solutions',
      description: 'Access your company workspace',
    },
    companyDetails: {
      industry: 'Digital Operations',
      email: 'support@globex.com',
      website: 'https://globex.localhost:5173',
    },
    subscription: { plan: 'professional', maxUsers: 250 },
    users: [
      { name: 'Priya Reddy', email: 'admin@globex.com', role: 'owner', status: 'active' },
      { name: 'Kiran Raju', email: 'kiran@globex.com', role: 'member', status: 'active' },
    ],
  },
  {
    name: 'Company A',
    slug: 'company-a',
    status: 'active',
    branding: {
      logo: 'COMPANY A',
      logoUrl: '/logos/company-a.svg',
      primaryColor: '#2563eb',
      welcomeMessage: 'Welcome to Company A',
      description: 'Sign in to Company A workspace',
    },
    companyDetails: {
      industry: 'SaaS Operations',
      email: 'support@company-a.com',
    },
    subscription: { plan: 'enterprise', maxUsers: 100 },
    users: [
      { name: 'Alice Owner', email: 'admin@company-a.com', role: 'owner', status: 'active' },
    ],
  },
  {
    name: 'Company B',
    slug: 'company-b',
    status: 'active',
    branding: {
      logo: 'COMPANY B',
      logoUrl: '/logos/company-b.svg',
      primaryColor: '#dc2626',
      welcomeMessage: 'Welcome to Company B',
      description: 'Sign in to Company B workspace',
    },
    companyDetails: {
      industry: 'Fintech Systems',
      email: 'support@company-b.com',
    },
    subscription: { plan: 'professional', maxUsers: 50 },
    users: [
      { name: 'Bob Owner', email: 'admin@company-b.com', role: 'owner', status: 'active' },
    ],
  },
];

const DEFAULT_DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Admin@123456!';

async function seedTenant(tenantsCol, spec, passwordHash) {
  const dbName = tenantDbNameFor(spec.slug);
  const now = new Date();

  await tenantsCol.updateOne(
    { slug: spec.slug },
    {
      $setOnInsert: {
        name: spec.name,
        slug: spec.slug,
        dbName,
        status: spec.status,
        branding: spec.branding,
        companyDetails: spec.companyDetails,
        subscription: spec.subscription,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true }
  );

  await tenantsCol.updateOne(
    { slug: spec.slug },
    {
      $set: {
        "branding.logoUrl": spec.branding.logoUrl,
        updatedAt: now,
      },
    }
  );
  const conn = getTenantConnection({ slug: spec.slug, dbName });
  const Role = getRoleModel(conn);
  const User = getUserModel(conn);

  for (const [roleName, permissions] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    const exists = await Role.findOne({ name: roleName });
    if (!exists) {
      await Role.create({ name: roleName, permissions, isSystem: true });
    }
  }

  for (const u of spec.users) {
    const exists = await User.findOne({ email: u.email });
    if (!exists) {
      await User.create({
        name: u.name,
        email: u.email,
        role: u.role,
        status: u.status,
        passwordHash,
      });
    }
  }

  console.log(`✔ Seeded ${spec.slug} → ${dbName} (owner: ${spec.users[0].email})`);
}

(async () => {
  try {
    await connectMaster();
    const tenantsCol = getTenantsCollection();
    await tenantsCol.createIndex({ slug: 1 }, { unique: true, name: 'slug_unique' });
    await tenantsCol.createIndex({ dbName: 1 }, { unique: true, name: 'dbName_unique' });

    const passwordHash = await hashPassword(DEFAULT_DEMO_PASSWORD);
    for (const spec of SEED_TENANTS) {
      await seedTenant(tenantsCol, spec, passwordHash);
    }

    console.log(`\nDemo login password for seeded accounts: ${DEFAULT_DEMO_PASSWORD}`);
    console.log(`Master DB: ${config.masterDbName}`);
  } catch (err) {
    console.error(`✖ Seed failed: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await disconnectMaster().catch(() => {});
  }
})();
