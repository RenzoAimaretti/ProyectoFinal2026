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
      'a version $from database is rebuilt as a fresh version 7 (H49)',
      () async {
        final db = _openLegacyDatabase(from);
        addTearDown(db.close);

        // Same tables, columns and indexes as a fresh install, and nothing else.
        await db.validateDatabaseSchema();

        final version = await db
            .customSelect('PRAGMA user_version')
            .getSingle();
        expect(version.data['user_version'], 7);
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

  test('a version 7 file is not touched on open (rows survive)', () async {
    final dir = Directory.systemTemp.createTempSync('v7keep');
    addTearDown(() => dir.deleteSync(recursive: true));
    final file = File('${dir.path}/v7.sqlite');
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
