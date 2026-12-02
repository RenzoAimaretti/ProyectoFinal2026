// The database guard for "a Client's user belongs to the Client's tenant", verified against a real
// database.
//
// Run from packages/backend: `node test/tenant-guard.integration.cjs`
// Creates and destroys a uniquely named scratch database; it never touches development records.
//
// The invariant relates two rows, so it has two sides. Both are exercised here, because a test that
// only covers the Client side would pass with the User side wide open — which is the state the
// prototype measured before the second trigger existed.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const path = require('node:path');
const { Client } = createRequire(require.resolve('@prisma/adapter-pg'))('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const TENANT_MISMATCH = /does not match/;

async function main() {
  const source = process.env.DATABASE_URL;
  if (!source) throw new Error('DATABASE_URL is required to provision an isolated test database');

  const name = `sprint5_tenant_guard_${randomBytes(6).toString('hex')}`;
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
        VALUES ('u-a','t-a','a@guard.test','h','PRODUCTOR',now()), ('u-b','t-b','b@guard.test','h','PRODUCTOR',now());
      INSERT INTO "Client" ("id","tenantId","name","updatedAt")
        VALUES ('c-a','t-a','Cliente A',now()), ('c-b','t-b','Cliente B',now());
    `);

    const accepts = async (label, query) => {
      await db.query(query);
      return label;
    };
    const rejects = async (label, query) => {
      await assert.rejects(
        () => db.query(query),
        (error) => TENANT_MISMATCH.test(error.message),
        `${label} was accepted, but it creates a cross-tenant link:\n${query}`,
      );
      return label;
    };

    // Client side.
    await accepts('link a client to a user of its own tenant', `UPDATE "Client" SET "userId" = 'u-a' WHERE "id" = 'c-a'`);
    await rejects('link a client to a user of another tenant', `UPDATE "Client" SET "userId" = 'u-a' WHERE "id" = 'c-b'`);
    await rejects('move a linked client to another tenant', `UPDATE "Client" SET "tenantId" = 't-b' WHERE "id" = 'c-a'`);
    await accepts('update a client without touching the link', `UPDATE "Client" SET "name" = 'Cliente A2' WHERE "id" = 'c-a'`);

    // Concurrency: the guard has to hold when the two rows are written at the same time. Without the
    // advisory lock both statements succeed under READ COMMITTED, because each trigger reads the
    // other table as of its own snapshot, and the cross-tenant row survives.
    await db.query(`
      INSERT INTO "User" ("id","tenantId","email","passwordHash",role,"updatedAt")
        VALUES ('u-c','t-a','c@guard.test','h','PRODUCTOR',now());
      INSERT INTO "Client" ("id","tenantId","name","updatedAt")
        VALUES ('c-c','t-a','Cliente C',now());
    `);
    const slow = new Client({ connectionString: scratch.toString() });
    const fast = new Client({ connectionString: scratch.toString() });
    await slow.connect();
    await fast.connect();
    try {
      await slow.query('BEGIN');
      await slow.query(`UPDATE "Client" SET "userId" = 'u-c' WHERE "id" = 'c-c'`);
      await fast.query('BEGIN');
      // Not awaited yet: it must block on the advisory lock, and the commit below is what releases it.
      const interleaved = fast
        .query(`UPDATE "User" SET "tenantId" = 't-b' WHERE "id" = 'u-c'`)
        .then(() => null, (error) => error);
      // Without this the ordering is a race and the test can pass for the wrong reason: the second
      // statement may reach the server after the commit, where the guard rejects it legitimately even
      // with no lock installed. The pause guarantees the second writer is in flight before the first
      // commits, which is the interleaving the guard has to survive.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await slow.query('COMMIT');
      const outcome = await interleaved;
      assert.ok(
        outcome instanceof Error && TENANT_MISMATCH.test(outcome.message),
        'a concurrent writer moved a user across tenants while a client was being linked to it',
      );
      await fast.query('ROLLBACK');
    } finally {
      await slow.end().catch(() => {});
      await fast.end().catch(() => {});
    }

    // Serialization: the advisory lock has to be taken before any row lock on these tables. That is
    // what keeps legitimate writers from deadlocking, and it is observable — with the lock taken
    // inside the row triggers instead, the second writer's first statement returns at once while the
    // first transaction is still open, and then the two queue for each other.
    await db.query(`
      INSERT INTO "User" ("id","tenantId","email","passwordHash",role,"updatedAt")
        VALUES ('u-d','t-a','d@guard.test','h','PRODUCTOR',now());
      INSERT INTO "Client" ("id","tenantId","name","updatedAt")
        VALUES ('c-d','t-a','Cliente D',now());
    `);
    const holder = new Client({ connectionString: scratch.toString() });
    const waiter = new Client({ connectionString: scratch.toString() });
    await holder.connect();
    await waiter.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(`UPDATE "Client" SET "name" = 'Cliente D1' WHERE "id" = 'c-d'`);
      await waiter.query('BEGIN');
      let waiterFinished = false;
      const waiterUpdate = waiter
        .query(`UPDATE "User" SET "tenantId" = 't-b' WHERE "id" = 'u-d'`)
        .then(() => { waiterFinished = true; }, () => { waiterFinished = true; });
      await new Promise((resolve) => setTimeout(resolve, 500));
      assert.equal(
        waiterFinished,
        false,
        'the second writer was not serialized: it ran while the first transaction was still open, which is the interleaving that deadlocks',
      );
      await holder.query('COMMIT');
      const waiterError = await waiterUpdate.then(() => null, (error) => error);
      assert.ok(
        !(waiterError instanceof Error && /deadlock detected/i.test(waiterError.message)),
        `the guard deadlocked two legitimate writers: ${waiterError?.message}`,
      );
      await waiter.query('ROLLBACK').catch(() => {});
    } finally {
      await holder.end().catch(() => {});
      await waiter.end().catch(() => {});
    }

    // User side: the same invariant seen from the other row.
    await rejects('move a user to another tenant while a client links it', `UPDATE "User" SET "tenantId" = 't-b' WHERE "id" = 'u-a'`);
    await accepts('move a user with no linked client to another tenant', `UPDATE "User" SET "tenantId" = 't-a' WHERE "id" = 'u-b'`);

    // Unlinking first must free the user.
    await accepts('unlink a client', `UPDATE "Client" SET "userId" = NULL WHERE "id" = 'c-a'`);
    await accepts('move the freed user to another tenant', `UPDATE "User" SET "tenantId" = 't-b' WHERE "id" = 'u-a'`);

    const { rows } = await db.query(`
      SELECT count(*)::int AS crossings FROM "Client" c
      JOIN "User" u ON u.id = c."userId"
      WHERE c."tenantId" <> u."tenantId"
    `);
    assert.equal(rows[0].crossings, 0, 'the guard left a cross-tenant link behind');

    console.log(`tenant-guard.integration: 10 guard checks passed on ${name}`);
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
