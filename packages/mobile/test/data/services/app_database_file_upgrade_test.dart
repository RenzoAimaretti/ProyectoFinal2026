import 'dart:io';

import 'package:drift/native.dart';
import 'package:drift_dev/api/migrations_native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/services/app_database.dart';

/// A real version 6 database FILE (user_version = 6, no operator columns,
/// rows in several tables) reopened by the current [AppDatabase] goes through
/// drift's own open path. Version 7 is the oldest supported schema (H49), so
/// the file is rebuilt: same schema as a fresh install, no old rows, foreign
/// keys on.
Future<File> buildV6File(Directory dir, {required bool withSession}) async {
  final file = File('${dir.path}/v6.sqlite');
  final seed = AppDatabase.forTesting(NativeDatabase(file));
  await seed.customSelect('SELECT 1').get(); // create current schema
  await seed.customStatement('ALTER TABLE receptions DROP COLUMN operator_id');
  await seed.customStatement(
      'ALTER TABLE machine_activities DROP COLUMN operator_id');
  if (withSession) {
    await seed.customStatement(
        "INSERT INTO sessions (id, user_id, email, full_name, role, token, "
        "last_accessed_at) VALUES ('s-1', 'user-1', 'e@e.com', 'U', "
        "'OPERARIO', 'tok', 0)");
  }
  await seed.customStatement(
      "INSERT INTO clients (id, name, active, created_at, updated_at) "
      "VALUES ('client-1', 'Cliente', 1, 0, 0)");
  await seed.customStatement(
      "INSERT INTO inputs (id, name, unit, active, created_at, updated_at) "
      "VALUES ('in-1', 'Glifosato', 'L', 1, 0, 0)");
  await seed.customStatement(
      "INSERT INTO receptions (id, client_id, date, status, created_at, "
      "updated_at) VALUES ('rec-1', 'client-1', 0, 'PENDING_VALIDATION', 0, 0)");
  await seed.customStatement(
      "INSERT INTO reception_items (id, reception_id, input_id, quantity, unit) "
      "VALUES ('ri-1', 'rec-1', 'in-1', 5, 'L')");
  await seed.customStatement(
      "INSERT INTO companies (id, name, cuit, active, created_at, updated_at) "
      "VALUES ('company-1', 'Eliggi', '30-1-1', 1, 0, 0)");
  await seed.customStatement(
      "INSERT INTO machines (id, company_id, name, status, created_at, "
      "updated_at) VALUES ('machine-1', 'company-1', 'Tractor', 'ACTIVE', 0, 0)");
  await seed.customStatement(
      "INSERT INTO machine_activities (id, machine_id, type, date, created_at, "
      "updated_at) VALUES ('act-1', 'machine-1', 'FUEL', 0, 0, 0)");
  await seed.customStatement('PRAGMA user_version = 6');
  await seed.close();
  return file;
}

void main() {
  late Directory dir;
  setUp(() {
    dir = Directory.systemTemp.createTempSync('v6probe');
    // Registered first, so it runs after each test's own db.close teardown.
    addTearDown(() => dir.deleteSync(recursive: true));
  });

  for (final withSession in [true, false]) {
    test('v6 file reopened at v8 is rebuilt (session: $withSession)',
        () async {
      final file = await buildV6File(dir, withSession: withSession);
      final db = AppDatabase.forTesting(NativeDatabase(file));
      addTearDown(db.close);

      final version =
          await db.customSelect('PRAGMA user_version').getSingle();
      expect(version.data.values.single, 8);
      await db.validateDatabaseSchema();

      for (final table in [
        'sessions',
        'clients',
        'receptions',
        'reception_items',
        'machine_activities',
      ]) {
        final count = await db
            .customSelect('SELECT COUNT(*) AS c FROM $table')
            .getSingle();
        expect(count.data['c'], 0, reason: table);
      }

      final foreignKeys =
          await db.customSelect('PRAGMA foreign_keys').getSingle();
      expect(foreignKeys.data['foreign_keys'], 1);

      // Typed writes and reads through drift work on the rebuilt schema.
      await db.customStatement(
          "INSERT INTO clients (id, name, active, created_at, updated_at) "
          "VALUES ('client-1', 'Cliente', 1, 0, 0)");
      expect(await db.select(db.clients).get(), hasLength(1));
    });
  }
}
