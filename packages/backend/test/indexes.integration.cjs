// Index coverage for the ordered list queries, verified against a real database.
//
// Run from packages/backend: `node test/indexes.integration.cjs`
// Creates and destroys a uniquely named scratch database; it never touches development records.
//
// What this asserts, and why it is asserted this way:
//   1. Each index the list queries depend on exists with the exact column order, read back from
//      pg_indexes rather than from the schema file. The schema can declare an index that a
//      migration never created; the database cannot lie about what it holds.
//   2. The planner is willing to use that index for the real query shape. Tables are empty here,
//      so the planner would prefer a sequential scan on cost grounds and tell us nothing; the
//      check runs with `enable_seqscan = off`, which asks the honest question — *can* this index
//      serve this filter and this ordering — while a missing index still fails, because with no
//      usable index the plan degrades to a sort over the whole relation.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const path = require('node:path');
const { Client } = createRequire(require.resolve('@prisma/adapter-pg'))('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

// [table, columns in index order, the query the index has to serve]
const REQUIRED = [
  {
    table: 'Expense',
    columns: ['companyId', 'date'],
    why: 'Expense.findAll filters a company and orders by date desc, createdAt desc',
    query: `SELECT "id" FROM "Expense"
            WHERE "companyId" = '00000000-0000-4000-8000-000000000001' AND "deletedAt" IS NULL
            ORDER BY "date" DESC, "createdAt" DESC`,
  },
  {
    table: 'MachineActivity',
    columns: ['companyId', 'date'],
    why: 'MachineActivity.findAllByCompany filters a company and orders by date desc, id asc',
    query: `SELECT "id" FROM "MachineActivity"
            WHERE "companyId" = '00000000-0000-4000-8000-000000000001'
            ORDER BY "date" DESC, "id" ASC`,
  },
  {
    table: 'Reception',
    columns: ['clientId', 'date'],
    why: 'Reception.findAllByClient filters a client and orders by date desc, id asc',
    query: `SELECT "id" FROM "Reception"
            WHERE "clientId" = '00000000-0000-4000-8000-000000000001'
            ORDER BY "date" DESC, "id" ASC`,
  },
];

async function main() {
  const source = process.env.DATABASE_URL;
  if (!source) throw new Error('DATABASE_URL is required to provision an isolated test database');

  const name = `sprint5_indexes_${randomBytes(6).toString('hex')}`;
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

    for (const required of REQUIRED) {
      // pg_indexes quotes an identifier only when it needs it (mixed case, reserved word), so the
      // comparison is done on the unquoted form to keep the assertion about column order, not about
      // how Postgres spells it.
      const expected = `(${required.columns.join(', ')})`;
      const unquote = (definition) => definition.replace(/"/g, '');
      const { rows } = await db.query(
        `SELECT indexname, indexdef FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = $1`,
        [required.table],
      );
      const match = rows.find((row) => unquote(row.indexdef).includes(expected));
      assert.ok(
        match,
        `Missing index on ${required.table}${expected}: ${required.why}\n` +
          `Found instead: ${rows.map((row) => row.indexdef).join('\n') || '(none)'}`,
      );

      const explain = await db.query(
        `SET enable_seqscan = off; EXPLAIN ${required.query}`,
      );
      const plan = explain.map((result) => result.rows.map((row) => row['QUERY PLAN']).join('\n'))
        .join('\n');
      assert.ok(
        plan.includes(match.indexname),
        `The planner cannot use ${match.indexname} for: ${required.why}\nPlan:\n${plan}`,
      );
    }

    console.log(`indexes.integration: ${REQUIRED.length} index checks passed on ${name}`);
  } finally {
    if (db) await db.end().catch(() => {});
    if (created) {
      await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`).catch(() => {});
    }
    await admin.end().catch(() => {});
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
