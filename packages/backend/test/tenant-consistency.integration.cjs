// Proves the consistency check actually catches a cross-tenant link, including one created by a
// writer that never touches the application — which is the only case the check exists for.
//
// Run from packages/backend: `node test/tenant-consistency.integration.cjs`
// Creates and destroys a uniquely named scratch database; it never touches development records.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const path = require('node:path');
const { Client } = createRequire(require.resolve('@prisma/adapter-pg'))('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const CHECK = path.join(__dirname, 'tenant-consistency.check.cjs');

function runCheck(databaseUrl) {
  return spawnSync(process.execPath, [CHECK], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    encoding: 'utf8',
    timeout: 60000,
  });
}

async function main() {
  const source = process.env.DATABASE_URL;
  if (!source) throw new Error('DATABASE_URL is required to provision an isolated test database');

  const name = `sprint5_tenant_check_${randomBytes(6).toString('hex')}`;
  const scratch = new URL(source);
  scratch.pathname = `/${name}`;
  assert.notEqual(new URL(source).pathname, scratch.pathname);

  const admin = new Client({ connectionString: source });
  let created = false;
  let db;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;

    process.env.DATABASE_URL = scratch.toString();
    const prismaCli = path.join(
      path.dirname(require.resolve('prisma/package.json')),
      'build',
      'index.js',
    );
    const migrate = spawnSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      cwd: path.join(__dirname, '..'),
      env: process.env,
      encoding: 'utf8',
      timeout: 180000,
    });
    if (migrate.status !== 0) {
      throw new Error(`Scratch migration failed (${migrate.status}): ${migrate.stderr || migrate.stdout}`);
    }

    db = new Client({ connectionString: scratch.toString() });
    await db.connect();
    await db.query(`
      INSERT INTO "Tenant" ("id","name","updatedAt") VALUES ('t-a','A',now()), ('t-b','B',now());
      INSERT INTO "User" ("id","tenantId","email","passwordHash",role,"updatedAt")
        VALUES ('u-a','t-a','a@check.test','h','PRODUCTOR',now());
      INSERT INTO "Client" ("id","tenantId","name","userId","updatedAt")
        VALUES ('c-a','t-a','Cliente A','u-a',now());
    `);

    const clean = runCheck(scratch.toString());
    assert.equal(
      clean.status,
      0,
      `a consistent database was reported as broken:\n${clean.stdout}\n${clean.stderr}`,
    );

    // The writer the check exists for: SQL that never passes through the application.
    await db.query(`UPDATE "Client" SET "tenantId" = 't-b' WHERE "id" = 'c-a'`);

    const broken = runCheck(scratch.toString());
    assert.equal(
      broken.status,
      1,
      `the check missed a cross-tenant link left by a direct SQL writer:\n${broken.stdout}`,
    );
    assert.match(broken.stderr, /c-a/, `the check did not name the offending client:\n${broken.stderr}`);
    assert.match(broken.stderr, /t-b/, `the check did not name the offending tenant:\n${broken.stderr}`);

    console.log('tenant-consistency.integration: clean database passes, injected cross-tenant link is caught');
  } finally {
    if (db) await db.end().catch(() => {});
    if (created) await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`).catch(() => {});
    await admin.end().catch(() => {});
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
