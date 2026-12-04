// Run `pnpm build` first, then `node test/tenant-scope.integration.cjs` from packages/backend.
// Requires DATABASE_URL for a disposable PostgreSQL instance. Creates and drops its own scratch database.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const path = require('node:path');
const { Client } = createRequire(require.resolve('@prisma/adapter-pg'))('pg');

async function main() {
  const source = process.env.DATABASE_URL;
  if (!source) throw new Error('DATABASE_URL is required for the scratch database');
  const base = new URL(source);
  const name = `sig_tenant_scope_${randomBytes(6).toString('hex')}`;
  const scratch = new URL(source);
  scratch.pathname = `/${name}`;
  assert.notEqual(base.pathname, scratch.pathname);
  const admin = new Client({ connectionString: source });
  let created = false;
  let seed;
  let prisma;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    process.env.DATABASE_URL = scratch.toString();
    const prismaCli = path.join(path.dirname(require.resolve('prisma/package.json')), 'build', 'index.js');
    const migrate = spawnSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      cwd: path.join(__dirname, '..'), env: process.env,
      encoding: 'utf8', timeout: 120000,
    });
    if (migrate.status !== 0) throw new Error(`Scratch migration failed (${migrate.status}): ${migrate.stderr || migrate.stdout}`);

    seed = new Client({ connectionString: scratch.toString() });
    await seed.connect();
    await seed.query('INSERT INTO "Tenant" ("id", "name", "updatedAt") VALUES ($1, $2, now()), ($3, $4, now())',
      ['tenant-scope-a', 'A', 'tenant-scope-b', 'B']);
    await seed.query('INSERT INTO "User" ("id", "tenantId", "email", "passwordHash", "role", "updatedAt") VALUES ($1, $2, $3, $4, $5, now())',
      ['user-scope-a', 'tenant-scope-a', 'scope-a@example.invalid', 'not-used', 'PRODUCTOR']);
    await seed.query('INSERT INTO "Client" ("id", "tenantId", "name", "userId", "updatedAt") VALUES ($1, $2, $3, $4, now())',
      ['client-scope-a', 'tenant-scope-a', 'Client A', 'user-scope-a']);

    const { PrismaService } = require('../dist/src/prisma/prisma.service');
    const { PrismaClientRepository } = require('../dist/src/entities/client/adapters/outbound/prisma-client.repository');
    prisma = new PrismaService();
    await prisma.$connect();
    const reader = new PrismaClientRepository(prisma);
    assert.equal(await reader.findClientIdByUserId({ userId: 'user-scope-a', tenantId: 'tenant-scope-a' }), 'client-scope-a');
    assert.equal(await reader.findClientIdByUserId({ userId: 'user-scope-a', tenantId: 'tenant-scope-b' }), null);
    console.log('Scratch client lookup: matching tenant returns client; mismatched tenant returns null.');
  } finally {
    if (prisma) await prisma.$disconnect();
    if (seed) await seed.end();
    if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.end();
    process.env.DATABASE_URL = source;
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
