import 'dart:io';

import 'package:drift/native.dart';
import 'package:drift_dev/api/migrations_native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/services/app_database.dart';

/// Opens [AppDatabase] on a database that an older build left behind: it
/// holds a `daily_reports` table without `task_id` (the version 1 shape), a
/// table later versions no longer have, one row, and `user_version` [from].
AppDatabase _openLegacyDatabase(int from, {bool foreignKeysOn = false}) {
  return AppDatabase.forTesting(
    NativeDatabase.memory(
      setup: (raw) {
        if (foreignKeysOn) raw.execute('PRAGMA foreign_keys = ON');
        raw.execute(
          'CREATE TABLE daily_reports (id TEXT NOT NULL PRIMARY KEY, '
          'status TEXT NOT NULL, date INTEGER NOT NULL)',
        );
        raw.execute(
          "INSERT INTO daily_reports VALUES ('dr-1', 'PENDING_SYNC', 0)",
        );
        raw.execute('CREATE TABLE legacy_drafts (id TEXT PRIMARY KEY)');
        // A child row pointing at a report: dropping the parent first would
        // fail while foreign keys are on.
        raw.execute(
          'CREATE TABLE daily_report_items (id TEXT NOT NULL PRIMARY KEY, '
          'daily_report_id TEXT NOT NULL REFERENCES daily_reports (id))',
        );
        raw.execute("INSERT INTO daily_report_items VALUES ('it-1', 'dr-1')");
        raw.execute('PRAGMA user_version = $from');
      },
    ),
  );
}

void main() {
  // Version 7 is the oldest schema still supported (H49): no real device ever
  // ran an older build, so an older database is rebuilt instead of migrated.
  for (var from = 1; from < 7; from++) {
    test(
      'a version $from database is rebuilt as a fresh version 9 (H49)',
      () async {
        final db = _openLegacyDatabase(from);
        addTearDown(db.close);

        // Same tables, columns and indexes as a fresh install, and nothing else.
        await db.validateDatabaseSchema();

        final version = await db
            .customSelect('PRAGMA user_version')
            .getSingle();
        expect(version.data['user_version'], 9);
        final reports = await db
            .customSelect('SELECT id FROM daily_reports')
            .get();
        expect(reports, isEmpty);
      },
    );
  }

  test('a fresh install matches the declared schema', () async {
    final db = AppDatabase.forTesting(NativeDatabase.memory());
    addTearDown(db.close);

    await db.validateDatabaseSchema();
  });

  test('foreign keys are enforced after a rebuild', () async {
    final db = _openLegacyDatabase(3);
    addTearDown(db.close);

    final foreignKeys = await db
        .customSelect('PRAGMA foreign_keys')
        .getSingle();
    expect(foreignKeys.data['foreign_keys'], 1);
  });

  test('a rebuild works even when the connection already enforces foreign '
      'keys', () async {
    final db = _openLegacyDatabase(3, foreignKeysOn: true);
    addTearDown(db.close);

    await db.validateDatabaseSchema();
    final items = await db
        .customSelect('SELECT id FROM daily_report_items')
        .get();
    expect(items, isEmpty);
  });

  test('a fresh install has no stocks table (H77)', () async {
    final db = AppDatabase.forTesting(NativeDatabase.memory());
    addTearDown(db.close);

    final stocks = await db
        .customSelect(
          "SELECT name FROM sqlite_master WHERE name LIKE '%stocks%'",
        )
        .get();
    expect(stocks, isEmpty);
  });

  test('a version 7 database drops the unused stocks table and keeps its '
      'other rows (H77)', () async {
    final dir = Directory.systemTemp.createTempSync('v7stocks');
    addTearDown(() => dir.deleteSync(recursive: true));
    final file = File('${dir.path}/v7.sqlite');
    // The current schema plus the version 7 `stocks` table, its index and a
    // row: what a version 7 install holds.
    final seed = AppDatabase.forTesting(NativeDatabase(file));
    await seed.customStatement(
      "INSERT INTO clients (id, name, active, created_at, updated_at) "
      "VALUES ('client-1', 'Cliente', 1, 0, 0)",
    );
    await seed.customStatement(
      'CREATE TABLE IF NOT EXISTS "stocks" ("id" TEXT NOT NULL, '
      '"client_id" TEXT NOT NULL REFERENCES clients (id), '
      '"input_id" TEXT NOT NULL, "quantity" REAL NOT NULL, '
      '"updated_at" INTEGER NOT NULL, PRIMARY KEY ("id"))',
    );
    await seed.customStatement(
      'CREATE UNIQUE INDEX IF NOT EXISTS unique_stocks_client_input '
      'ON stocks (client_id, input_id)',
    );
    await seed.customStatement(
      "INSERT INTO stocks VALUES ('stock-1', 'client-1', 'input-1', 3, 0)",
    );
    await seed.customStatement('PRAGMA user_version = 7');
    await seed.close();

    final db = AppDatabase.forTesting(NativeDatabase(file));
    addTearDown(db.close);

    final version = await db.customSelect('PRAGMA user_version').getSingle();
    expect(version.data['user_version'], 9);
    final stocks = await db
        .customSelect(
          "SELECT name FROM sqlite_master WHERE name LIKE '%stocks%'",
        )
        .get();
    expect(stocks, isEmpty);
    expect(await db.select(db.clients).get(), hasLength(1));
    await db.validateDatabaseSchema();
  });

  test('a current version file is not touched on open (rows survive)',
      () async {
    final dir = Directory.systemTemp.createTempSync('v8keep');
    addTearDown(() => dir.deleteSync(recursive: true));
    final file = File('${dir.path}/v8.sqlite');
    final first = AppDatabase.forTesting(NativeDatabase(file));
    await first.customStatement(
      "INSERT INTO clients (id, name, active, created_at, updated_at) "
      "VALUES ('client-1', 'Cliente', 1, 0, 0)",
    );
    await first.close();
    final before = file.readAsBytesSync();

    final db = AppDatabase.forTesting(NativeDatabase(file));
    expect(await db.select(db.clients).get(), hasLength(1));
    await db.validateDatabaseSchema();
    final foreignKeys = await db
        .customSelect('PRAGMA foreign_keys')
        .getSingle();
    expect(foreignKeys.data['foreign_keys'], 1);
    await db.close();

    expect(file.readAsBytesSync(), before);
  });
}
