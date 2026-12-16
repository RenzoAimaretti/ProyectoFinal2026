import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_reception_repository.dart';
import 'package:mobile/data/services/app_database.dart' hide Reception, ReceptionItem;
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/reception.dart';

import 'drift_test_helper.dart';

void main() {
  late AppDatabase db;
  late DriftReceptionRepository sut;

  setUp(() async {
    db = createTestDatabase();
    sut = DriftReceptionRepository(db);

    // Insertar FKs requeridas.
    await db.into(db.clients).insert(ClientsCompanion.insert(
          id: Value('client-1'),
          name: 'Cliente Test',
        ));
    await db.into(db.inputs).insert(InputsCompanion.insert(
          id: Value('input-1'),
          name: 'Glifosato',
          unit: 'L',
        ));
  });

  tearDown(() => db.close());

  test('create + watchAll refleja la recepción (solo lectura)', () async {
    final reception = Reception(
      clientId: 'client-1',
      date: DateTime(2026, 6, 15),
      status: ReceptionStatus.PENDING_VALIDATION,
    );
    final items = [
      const ReceptionItem(inputId: 'input-1', quantity: 100, unit: 'L'),
    ];

    final id = await sut.create(reception, items);
    expect(id, isNotEmpty);

    final all = await sut.watchAll().first;
    expect(all, hasLength(1));
    expect(all.first.status, ReceptionStatus.PENDING_VALIDATION);
  });

  test('create persists the operator and reads it back', () async {
    await sut.create(
      Reception(
        operatorId: 'operator-1',
        clientId: 'client-1',
        date: DateTime(2026, 6, 15),
        status: ReceptionStatus.PENDING_VALIDATION,
      ),
      const [ReceptionItem(inputId: 'input-1', quantity: 100, unit: 'L')],
    );

    final all = await sut.watchAll().first;
    expect(all.single.operatorId, 'operator-1');
    final row = await db.select(db.receptions).getSingle();
    expect(row.operatorId, 'operator-1');
  });

  test('watchSummaries resuelve clientName por join', () async {
    await sut.create(
      Reception(
        clientId: 'client-1',
        date: DateTime(2026, 6, 15),
        status: ReceptionStatus.VALIDATED,
      ),
      [
        const ReceptionItem(inputId: 'input-1', quantity: 100, unit: 'L'),
      ],
    );

    final result = await sut.watchSummaries().first;
    expect(result, hasLength(1));
    expect(result.first.clientName, 'Cliente Test');
  });
  group('H40: createWithPhotos', () {
    Reception newReception() => Reception(
          operatorId: 'operator-1',
          clientId: 'client-1',
          date: DateTime(2026, 6, 15),
          status: ReceptionStatus.PENDING_VALIDATION,
        );
    const items = [ReceptionItem(inputId: 'input-1', quantity: 100, unit: 'L')];

    Future<List<String>> queueEntities() async {
      final rows = await db
          .customSelect('SELECT entity FROM sync_queue ORDER BY rowid')
          .get();
      return rows.map((r) => r.read<String>('entity')).toList();
    }

    test('saves the photo rows with the reception, queued after it', () async {
      final id = await sut.createWithPhotos(
        newReception(),
        items,
        const ['/docs/photos/a.jpg', '/docs/photos/b.jpg'],
      );

      final photos = await (db.select(db.photos)
            ..orderBy([(t) => OrderingTerm(expression: t.orderIndex)]))
          .get();
      expect(photos.map((p) => p.entityType), ['RECEPTION', 'RECEPTION']);
      expect(photos.map((p) => p.entityId), [id, id]);
      expect(photos.map((p) => p.localPath),
          ['/docs/photos/a.jpg', '/docs/photos/b.jpg']);
      expect(photos.map((p) => p.orderIndex), [0, 1]);
      expect(await queueEntities(), ['RECEPTION', 'PHOTO', 'PHOTO']);
    });

    test('a failing photo insert leaves no reception, item, photo or queue row',
        () async {
      await db.customStatement(
        "CREATE TRIGGER fail_photo BEFORE INSERT ON photos "
        "BEGIN SELECT RAISE(ABORT, 'disk I/O error'); END;",
      );

      await expectLater(
        sut.createWithPhotos(
            newReception(), items, const ['/docs/photos/a.jpg']),
        throwsA(anything),
      );

      expect(await db.select(db.receptions).get(), isEmpty);
      expect(await db.select(db.receptionItems).get(), isEmpty);
      expect(await db.select(db.photos).get(), isEmpty);
      expect(await db.select(db.syncQueue).get(), isEmpty);
    });
  });
}
