import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_daily_report_repository.dart';
import 'package:mobile/data/repositories/drift_reception_repository.dart';
import 'package:mobile/data/sync/photo_sync_handler.dart';
import 'package:mobile/data/services/app_database.dart'
    hide DailyReport, DailyReportItem, Reception, ReceptionItem;
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/reception.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/models/sync_queue_item.dart';
import 'package:mobile/domain/repositories/access_token_refresher.dart';
import 'package:mobile/domain/repositories/photo_remote_repository.dart';
import 'package:mobile/domain/repositories/session_repository.dart';
import 'package:mobile/domain/validation/photo_file_rule.dart';
import 'package:path/path.dart' as p;

import '../repositories/drift_test_helper.dart';

/// S8.1, S8.2 — the PHOTO handler uploads a stored photo of a reception or a
/// daily report with its own id; session, owner check (the parent's operator)
/// and refresh-on-401 follow the other handlers.
void main() {
  const jpeg = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1];
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d];
  const webp = [0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];

  late AppDatabase db;
  late Directory files;

  setUp(() async {
    db = createTestDatabase();
    files = await Directory.systemTemp.createTemp('photo-sync-');
    await db
        .into(db.clients)
        .insert(
          ClientsCompanion.insert(id: Value('client-1'), name: 'Cliente Test'),
        );
    await db
        .into(db.inputs)
        .insert(
          InputsCompanion.insert(
            id: Value('input-1'),
            name: 'Urea',
            unit: 'kg',
          ),
        );
  });

  tearDown(() async {
    await db.close();
    if (await files.exists()) await files.delete(recursive: true);
  });

  Future<String> writeFile(String name, List<int> bytes) async {
    final file = File(p.join(files.path, name));
    await file.writeAsBytes(bytes);
    return file.path;
  }

  Future<List<String>> photoIdsOf(String entityId) async {
    final rows =
        await (db.select(db.photos)
              ..where((t) => t.entityId.equals(entityId))
              ..orderBy([(t) => OrderingTerm.asc(t.orderIndex)]))
            .get();
    return [for (final row in rows) row.id];
  }

  /// Saves a reception of [operatorId] with one photo per path; returns the
  /// photo ids in order.
  Future<List<String>> seedReception(
    List<String> paths, {
    String? operatorId = 'u1',
    String id = 'rec-1',
  }) async {
    await DriftReceptionRepository(db).createWithPhotos(
      Reception(
        id: id,
        operatorId: operatorId,
        clientId: 'client-1',
        date: DateTime.utc(2026, 6, 15, 10),
        status: ReceptionStatus.pendingValidation,
      ),
      const [ReceptionItem(inputId: 'input-1', quantity: 1, unit: 'kg')],
      paths,
    );
    return photoIdsOf(id);
  }

  SyncQueueItem itemFor(String photoId) => SyncQueueItem(
    id: 'q-$photoId',
    entity: 'PHOTO',
    entityId: photoId,
    operation: SyncOperation.create,
    attempts: 0,
  );

  PhotoSyncHandler handlerWith(
    _FakeRemote remote, {
    _FakeSessions? sessions,
    _FakeRefresher? refresher,
  }) => PhotoSyncHandler(
    db: db,
    remoteRepository: remote,
    sessionRepository: sessions ?? (_FakeSessions()..seed('tok')),
    tokenRefresher: refresher ?? _FakeRefresher(),
  );

  test('sends only CREATE rows', () {
    expect(handlerWith(_FakeRemote()).operations, {SyncOperation.create});
  });

  test(
    'uploads a reception photo with its id, order, format and bytes',
    () async {
      final ids = await seedReception([
        await writeFile('a.jpg', jpeg),
        await writeFile('b.jpg', png),
      ]);
      final remote = _FakeRemote();

      await handlerWith(remote).handle(itemFor(ids[1]));

      final call = remote.calls.single;
      expect(call.token, 'tok');
      expect(call.photo.photoId, ids[1]);
      expect(call.photo.entityType, PhotoEntityType.reception);
      expect(call.photo.entityId, 'rec-1');
      expect(call.photo.orderIndex, 1);
      // The signature decides, not the `.jpg` extension.
      expect(call.photo.format, PhotoFormat.png);
      expect(call.photo.bytes, png);
    },
  );

  /// A daily report `rep-1` of `u1` with one WEBP photo; returns its id.
  Future<String> seedDailyReportWithPhoto() async {
    await db
        .into(db.companies)
        .insert(
          CompaniesCompanion.insert(
            id: Value('company-1'),
            name: 'Firma',
            cuit: '30-12345678-9',
          ),
        );
    await db
        .into(db.farms)
        .insert(
          FarmsCompanion.insert(
            id: Value('farm-1'),
            clientId: 'client-1',
            name: 'Campo',
            surface: 10,
          ),
        );
    await db
        .into(db.lots)
        .insert(
          LotsCompanion.insert(
            id: Value('lot-1'),
            farmId: 'farm-1',
            name: 'Lote',
            area: 10,
          ),
        );
    await db
        .into(db.laborTypes)
        .insert(
          LaborTypesCompanion.insert(id: Value('labor-1'), name: 'Siembra'),
        );
    await db
        .into(db.tasks)
        .insert(
          TasksCompanion.insert(
            id: Value('task-1'),
            lotId: 'lot-1',
            laborTypeId: 'labor-1',
            status: 'PENDING',
          ),
        );
    await DriftDailyReportRepository(db).createWithPhotos(
      DailyReport(
        id: 'rep-1',
        operatorId: 'u1',
        companyId: 'company-1',
        taskId: 'task-1',
        lotId: 'lot-1',
        laborTypeId: 'labor-1',
        date: DateTime(2026, 6, 15),
        hectares: 1,
        hours: 1,
        status: DailyReportStatus.pendingApproval,
      ),
      const [DailyReportItem(inputId: 'input-1', quantity: 1, unit: 'kg')],
      [await writeFile('c.webp', webp)],
    );
    return (await photoIdsOf('rep-1')).single;
  }

  test('uploads a daily report photo of the session user', () async {
    final photoId = await seedDailyReportWithPhoto();
    final remote = _FakeRemote();

    await handlerWith(remote).handle(itemFor(photoId));

    final call = remote.calls.single;
    expect(call.photo.entityType, PhotoEntityType.dailyReport);
    expect(call.photo.entityId, 'rep-1');
    expect(call.photo.format, PhotoFormat.webp);
  });

  test('a photo of a rejected daily report is not uploaded and waits for it',
      () async {
    final photoId = await seedDailyReportWithPhoto();
    final parentRow = await (db.select(
      db.syncQueue,
    )..where((t) => t.entityId.equals('rep-1'))).getSingle();
    await db.syncQueueDao.markFailed(parentRow.id, 'Rechazado');
    final remote = _FakeRemote();

    await expectLater(
      handlerWith(remote).handle(itemFor(photoId)),
      throwsA(
        isA<SyncPermanentException>().having(
          (e) => e.message,
          'message',
          'Se envía cuando se reenvíe su parte diario',
        ),
      ),
    );
    expect(remote.calls, isEmpty);
  });

  test('a retry sends the same photo id again', () async {
    final id = (await seedReception([await writeFile('a.jpg', jpeg)])).single;
    final remote = _FakeRemote()
      ..errors.add(const SyncRetriableException('down'));
    final handler = handlerWith(remote);

    await expectLater(
      handler.handle(itemFor(id)),
      throwsA(isA<SyncRetriableException>()),
    );
    await handler.handle(itemFor(id));

    expect(remote.calls.map((c) => c.photo.photoId), [id, id]);
  });

  test('a photo of another user is not sent', () async {
    final id = (await seedReception([
      await writeFile('a.jpg', jpeg),
    ], operatorId: 'u2')).single;
    final remote = _FakeRemote();

    await expectLater(
      handlerWith(remote).handle(itemFor(id)),
      throwsA(
        isA<SyncPermanentException>().having(
          (e) => e.message,
          'message',
          'La foto pertenece a otro usuario: no se envía con esta sesión',
        ),
      ),
    );
    expect(remote.calls, isEmpty);
  });

  test('a photo whose row is gone is a permanent rejection', () async {
    final remote = _FakeRemote();

    await expectLater(
      handlerWith(remote).handle(itemFor('missing')),
      throwsA(
        isA<SyncPermanentException>().having(
          (e) => e.message,
          'message',
          'Foto missing no encontrada',
        ),
      ),
    );
    expect(remote.calls, isEmpty);
  });

  test(
    'a photo whose parent record is gone is a permanent rejection',
    () async {
      final id = (await seedReception([await writeFile('a.jpg', jpeg)])).single;
      await (db.delete(db.receptionItems)).go();
      await (db.delete(db.receptions)).go();
      final remote = _FakeRemote();

      await expectLater(
        handlerWith(remote).handle(itemFor(id)),
        throwsA(
          isA<SyncPermanentException>().having(
            (e) => e.message,
            'message',
            'El registro de la foto $id ya no está en el dispositivo',
          ),
        ),
      );
      expect(remote.calls, isEmpty);
    },
  );

  test(
    'a missing local file is a permanent rejection with a clear message',
    () async {
      final id = (await seedReception([p.join(files.path, 'gone.jpg')])).single;
      final remote = _FakeRemote();

      await expectLater(
        handlerWith(remote).handle(itemFor(id)),
        throwsA(
          isA<SyncPermanentException>().having(
            (e) => e.message,
            'message',
            'El archivo de la foto ya no está en el dispositivo',
          ),
        ),
      );
      expect(remote.calls, isEmpty);
    },
  );

  test(
    'a file that is not JPG, PNG or WEBP is a permanent rejection',
    () async {
      final id = (await seedReception([
        await writeFile('a.gif', const [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]),
      ])).single;
      final remote = _FakeRemote();

      await expectLater(
        handlerWith(remote).handle(itemFor(id)),
        throwsA(
          isA<SyncPermanentException>().having(
            (e) => e.message,
            'message',
            'La foto no es JPG, PNG o WEBP: no se puede enviar',
          ),
        ),
      );
      expect(remote.calls, isEmpty);
    },
  );

  test('a file over 6 MB is a permanent rejection', () async {
    final big = List<int>.filled(maxPhotoBytes + 1, 0)..setAll(0, jpeg);
    final id = (await seedReception([await writeFile('big.jpg', big)])).single;
    final remote = _FakeRemote();

    await expectLater(
      handlerWith(remote).handle(itemFor(id)),
      throwsA(
        isA<SyncPermanentException>().having(
          (e) => e.message,
          'message',
          'La foto supera los 6 MB: no se puede enviar',
        ),
      ),
    );
    expect(remote.calls, isEmpty);
  });

  test(
    '401 -> refreshes the token once and retries with the new one',
    () async {
      final id = (await seedReception([await writeFile('a.jpg', jpeg)])).single;
      final remote = _FakeRemote()
        ..errors.add(const SyncUnauthorizedException('expired'));
      final refresher = _FakeRefresher();

      await handlerWith(remote, refresher: refresher).handle(itemFor(id));

      expect(refresher.calls, 1);
      expect(remote.calls.map((c) => c.token), ['tok', 'new-tok']);
    },
  );

  test('server rejections (400/404/409) propagate as permanent', () async {
    final id = (await seedReception([await writeFile('a.jpg', jpeg)])).single;
    final remote = _FakeRemote()
      ..errors.add(const SyncPermanentException('Álbum completo'));

    await expectLater(
      handlerWith(remote).handle(itemFor(id)),
      throwsA(
        isA<SyncPermanentException>().having(
          (e) => e.message,
          'message',
          'Álbum completo',
        ),
      ),
    );
  });

  test('no session -> the row waits for the operator', () async {
    final id = (await seedReception([await writeFile('a.jpg', jpeg)])).single;
    final remote = _FakeRemote();

    await expectLater(
      handlerWith(remote, sessions: _FakeSessions()).handle(itemFor(id)),
      throwsA(isA<SyncSessionUnavailableException>()),
    );
    expect(remote.calls, isEmpty);
  });
}

class _Call {
  _Call(this.photo, this.token);
  final PhotoUpload photo;
  final String token;
}

class _FakeRemote implements PhotoRemoteRepository {
  final List<_Call> calls = [];
  final List<Exception> errors = [];

  @override
  Future<void> upload(PhotoUpload photo, {required String token}) async {
    calls.add(_Call(photo, token));
    if (errors.isNotEmpty) throw errors.removeAt(0);
  }
}

class _FakeRefresher implements AccessTokenRefresher {
  int calls = 0;

  @override
  Future<String> refreshAccessToken() async {
    calls++;
    return 'new-tok';
  }
}

class _FakeSessions implements SessionRepository {
  Session? _session;

  void seed(String token) {
    _session = Session(
      userId: 'u1',
      email: 'e@e.com',
      fullName: 'U',
      role: UserRole.operario,
      token: token,
      refreshToken: 'ref',
      lastAccessedAt: DateTime(2026, 1, 1),
    );
  }

  @override
  Future<Session?> current() async => _session;

  @override
  Future<void> save(Session session) async => _session = session;

  @override
  Future<void> clear() async => _session = null;

  @override
  Future<bool> clearIfCurrent({
    required String userId,
    required String? refreshToken,
  }) async => false;

  @override
  Future<Session?> replaceIfCurrent(
    Session Function(Session stored) update, {
    required String userId,
    required String? refreshToken,
  }) async => null;
}
