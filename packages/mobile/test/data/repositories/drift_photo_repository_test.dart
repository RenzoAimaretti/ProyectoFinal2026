import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_photo_repository.dart';
import 'package:mobile/data/services/app_database.dart' hide Photo;
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/photo.dart';

import 'drift_test_helper.dart';

void main() {
  late AppDatabase db;
  late DriftPhotoRepository sut;

  setUp(() {
    db = createTestDatabase();
    sut = DriftPhotoRepository(db);
  });

  tearDown(() => db.close());

  test('add stores the photo row and queues it as PHOTO', () async {
    await sut.add(
      const Photo(
        entityType: PhotoEntityType.DAILY_REPORT,
        entityId: 'dr-1',
        localPath: '/docs/photos/a.jpg',
        orderIndex: 2,
      ),
    );

    final row = await db.select(db.photos).getSingle();
    expect(row.entityType, 'DAILY_REPORT');
    expect(row.entityId, 'dr-1');
    expect(row.localPath, '/docs/photos/a.jpg');
    expect(row.orderIndex, 2);
    final queued = await db.select(db.syncQueue).getSingle();
    expect(queued.entity, 'PHOTO');
    expect(queued.entityId, row.id);
    expect(queued.operation, 'CREATE');
  });

  test('a failing queue insert rolls the photo row back', () async {
    await db.customStatement(
      "CREATE TRIGGER fail_queue BEFORE INSERT ON sync_queue "
      "BEGIN SELECT RAISE(ABORT, 'disk I/O error'); END;",
    );

    await expectLater(
      sut.add(
        const Photo(
          entityType: PhotoEntityType.RECEPTION,
          entityId: 'rec-1',
          localPath: '/docs/photos/a.jpg',
        ),
      ),
      throwsA(anything),
    );

    expect(await db.select(db.photos).get(), isEmpty);
  });
}
