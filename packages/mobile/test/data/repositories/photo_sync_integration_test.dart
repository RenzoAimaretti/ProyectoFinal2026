import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/drift_reception_repository.dart';
import 'package:mobile/data/repositories/drift_rejected_sync_repository.dart';
import 'package:mobile/data/repositories/drift_sync_queue_store.dart';
import 'package:mobile/data/repositories/http_photo_repository.dart';
import 'package:mobile/data/repositories/http_reception_repository.dart';
import 'package:mobile/data/repositories/photo_sync_handler.dart';
import 'package:mobile/data/repositories/reception_sync_handler.dart';
import 'package:mobile/data/repositories/sync_queue_writer.dart';
import 'package:mobile/data/services/app_database.dart'
    hide Reception, ReceptionItem;
import 'package:mobile/data/services/photo_api_service.dart';
import 'package:mobile/data/services/reception_api_service.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/reception.dart';
import 'package:mobile/domain/models/rejected_sync_item.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/repositories/access_token_refresher.dart';
import 'package:mobile/domain/repositories/session_repository.dart';
import 'package:mobile/domain/services/sync_delay_port.dart';
import 'package:mobile/domain/services/sync_engine.dart';
import 'package:path/path.dart' as p;

import 'drift_test_helper.dart';

/// S8.1 — with the real engine, queue and handlers, a saved reception goes
/// out first and then its photos; a sent photo leaves the queue, so it no
/// longer counts as pending. PHOTO/DELETE rows stay untouched.
void main() {
  const jpeg = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1];

  late AppDatabase db;
  late Directory files;
  late List<http.Request> requests;
  late _Refresher refresher;

  setUp(() async {
    db = createTestDatabase();
    files = await Directory.systemTemp.createTemp('photo-sync-int-');
    requests = [];
    refresher = _Refresher();
    await db
        .into(db.clients)
        .insert(ClientsCompanion.insert(id: Value('client-1'), name: 'C'));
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

  Future<List<String>> saveReceptionWithPhotos(
    int count, {
    String id = 'rec-1',
    String owner = 'u1',
  }) async {
    final paths = <String>[];
    for (var i = 0; i < count; i++) {
      final file = File(p.join(files.path, '$id-p$i.jpg'));
      await file.writeAsBytes(jpeg);
      paths.add(file.path);
    }
    await DriftReceptionRepository(db).createWithPhotos(
      Reception(
        id: id,
        operatorId: owner,
        clientId: 'client-1',
        date: DateTime.utc(2026, 6, 15),
        status: ReceptionStatus.PENDING_VALIDATION,
      ),
      const [ReceptionItem(inputId: 'input-1', quantity: 1, unit: 'kg')],
      paths,
    );
    return paths;
  }

  SyncEngine engineAnswering(http.Response Function(http.Request) answer) {
    final client = MockClient((request) async {
      requests.add(request);
      return answer(request);
    });
    final sessions = _Sessions();
    return SyncEngine(
      queue: DriftSyncQueueStore(db),
      handlers: {
        SyncEntity.reception: ReceptionSyncHandler(
          db: db,
          remoteRepository: HttpReceptionRepository(
            apiService: ReceptionApiService(
              client: client,
              baseUrl: 'http://t',
            ),
          ),
          sessionRepository: sessions,
          tokenRefresher: refresher,
        ),
        SyncEntity.photo: PhotoSyncHandler(
          db: db,
          remoteRepository: HttpPhotoRepository(
            apiService: PhotoApiService(client: client, baseUrl: 'http://t'),
          ),
          sessionRepository: sessions,
          tokenRefresher: refresher,
        ),
      },
      delayer: _Delayer(),
    );
  }

  /// (entity, status, attempts) of every queue row, oldest first.
  Future<List<(String, String, int)>> queue() async => [
    for (final row in await (db.select(
      db.syncQueue,
    )..orderBy([(t) => OrderingTerm.asc(t.createdAt)])).get())
      (row.entity, row.status, row.attempts),
  ];

  test('the reception goes first, then its photos; sent photos stop counting '
      'as pending', () async {
    await saveReceptionWithPhotos(2);
    // A PHOTO/DELETE row (deleting a photo is an open decision): untouched.
    await db
        .into(db.syncQueue)
        .insert(
          SyncQueueCompanion.insert(
            id: Value('photo-delete'),
            entity: SyncEntity.photo,
            entityId: 'old-photo',
            operation: 'DELETE',
          ),
        );
    expect(await db.syncQueueDao.watchPendingCount().first, 4);

    await engineAnswering((_) => http.Response('{}', 201)).runCycle();

    expect(requests.map((r) => r.url.path), [
      '/receptions',
      '/receptions/rec-1/photos',
      '/receptions/rec-1/photos',
    ]);
    final photoIds = [
      for (final row in await (db.select(
        db.photos,
      )..orderBy([(t) => OrderingTerm.asc(t.orderIndex)])).get())
        row.id,
    ];
    expect([
      for (final r in requests.skip(1)) (jsonDecode(r.body) as Map)['id'],
    ], photoIds);
    final rows = await db.select(db.syncQueue).get();
    expect(rows.map((r) => (r.id, r.status, r.attempts)), [
      ('photo-delete', 'PENDING', 0),
    ]);
    expect(await db.syncQueueDao.watchPendingCount().first, 1);
  });

  test('a photo the server rejects for good is FAILED with its message and '
      'the next photo still goes out', () async {
    await saveReceptionWithPhotos(2);
    var photoRequests = 0;

    await engineAnswering((request) {
      if (!request.url.path.endsWith('/photos')) {
        return http.Response('{}', 201);
      }
      photoRequests++;
      return photoRequests == 1
          ? http.Response(jsonEncode({'message': 'Álbum completo'}), 409)
          : http.Response('{}', 201);
    }).runCycle();

    final rows = await db.select(db.syncQueue).get();
    expect(rows.map((r) => (r.entity, r.status, r.lastError)), [
      (SyncEntity.photo, 'FAILED', 'Álbum completo'),
    ]);
    expect(photoRequests, 2);
  });

  test(
    'a network failure keeps the photo PENDING for the next cycle',
    () async {
      await saveReceptionWithPhotos(1);

      await engineAnswering((request) {
        if (request.url.path.endsWith('/photos')) {
          throw const SocketException('offline');
        }
        return http.Response('{}', 201);
      }).runCycle();

      final rows = await db.select(db.syncQueue).get();
      expect(rows.map((r) => (r.entity, r.status)), [
        (SyncEntity.photo, 'PENDING'),
      ]);
    },
  );

  test('T55 verifier P2: a parent that fails with a 503 holds its photos: no '
      'photo request goes out', () async {
    await saveReceptionWithPhotos(2);

    await engineAnswering((_) => http.Response('{}', 503)).runCycle();

    expect(requests.every((r) => r.url.path == '/receptions'), isTrue);
    expect(await queue(), [
      (SyncEntity.reception, 'PENDING', 5),
      (SyncEntity.photo, 'PENDING', 0),
      (SyncEntity.photo, 'PENDING', 0),
    ]);
  });

  test('T55 verifier P3 (pins current behavior): a rejected parent still '
      'lets its photos go and fail; Reintentar on the parent alone does not '
      'resend them', () async {
    await saveReceptionWithPhotos(1);

    await engineAnswering(
      (r) => r.url.path.endsWith('/photos')
          ? http.Response(jsonEncode({'message': 'Reception not found'}), 404)
          : http.Response(jsonEncode({'message': 'bad'}), 400),
    ).runCycle();

    expect(requests.map((r) => r.url.path), [
      '/receptions',
      '/receptions/rec-1/photos',
    ]);
    expect(await queue(), [
      (SyncEntity.reception, 'FAILED', 1),
      (SyncEntity.photo, 'FAILED', 1),
    ]);

    final parentRow = (await db.select(db.syncQueue).get()).firstWhere(
      (r) => r.entity == SyncEntity.reception,
    );
    await db.syncQueueDao.retryFailed(parentRow.id);
    requests.clear();
    await engineAnswering((_) => http.Response('{}', 201)).runCycle();

    expect(requests.map((r) => r.url.path), ['/receptions']);
    expect(await queue(), [(SyncEntity.photo, 'FAILED', 1)]);
  });

  test('T55 verifier P4: the photos of a reception of another user are '
      'never sent', () async {
    await saveReceptionWithPhotos(1, id: 'rec-x', owner: 'other');

    await engineAnswering((_) => http.Response('{}', 201)).runCycle();

    expect(requests, isEmpty);
    expect(await queue(), [
      (SyncEntity.reception, 'FAILED', 1),
      (SyncEntity.photo, 'FAILED', 1),
    ]);
  });

  test('T55 verifier P5: discarding one rejected photo keeps its parent and '
      'sibling; discarding a rejected parent removes its photos', () async {
    await saveReceptionWithPhotos(2);
    var photoRequests = 0;
    await engineAnswering((r) {
      if (!r.url.path.endsWith('/photos')) return http.Response('{}', 201);
      photoRequests++;
      return http.Response(jsonEncode({'message': 'x'}), 409);
    }).runCycle();
    expect(photoRequests, 2);

    final repository = DriftRejectedSyncRepository(db);
    final items = await repository.watchRejected().first;
    expect(items.map((i) => i.kind), [
      RejectedSyncKind.receptionPhoto,
      RejectedSyncKind.receptionPhoto,
    ]);
    final paths = await repository.discard(items.first.queueId);
    expect(paths, hasLength(1));
    expect(await db.select(db.photos).get(), hasLength(1));
    expect(await db.select(db.receptions).get(), hasLength(1));
    expect(await queue(), [(SyncEntity.photo, 'FAILED', 1)]);

    await saveReceptionWithPhotos(1, id: 'rec-2');
    await engineAnswering(
      (r) => r.url.path.endsWith('/photos')
          ? http.Response('{}', 404)
          : http.Response('{}', 400),
    ).runCycle();
    final parent = (await repository.watchRejected().first).firstWhere(
      (i) => i.kind == RejectedSyncKind.reception,
    );
    await repository.discard(parent.queueId);

    expect((await db.select(db.photos).get()).map((x) => x.entityId), [
      'rec-1',
    ]);
    expect(await db.select(db.syncQueue).get(), hasLength(1));
  });

  test('T55 verifier P6: a 401 refreshes once and the photo goes with the '
      'new token; the data URL matches the backend pattern', () async {
    final backendDataUrl = RegExp(
      r'^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/]+={0,2})$',
    );
    await saveReceptionWithPhotos(1);
    var photoCalls = 0;

    await engineAnswering((r) {
      if (!r.url.path.endsWith('/photos')) return http.Response('{}', 201);
      photoCalls++;
      return photoCalls == 1
          ? http.Response('{}', 401)
          : http.Response('{}', 201);
    }).runCycle();

    final photoRequests = requests
        .where((r) => r.url.path.endsWith('/photos'))
        .toList();
    expect(photoRequests.map((r) => r.headers['Authorization']), [
      'Bearer tok',
      'Bearer new-tok',
    ]);
    expect(refresher.calls, 1);
    final body = jsonDecode(photoRequests.last.body) as Map;
    expect(
      backendDataUrl.firstMatch(body['dataUrl'] as String)!.group(1),
      'image/jpeg',
    );
    expect(body['orderIndex'], 0);
    expect(RegExp(r'^[0-9a-f-]{36}$').hasMatch(body['id'] as String), isTrue);
    expect(await queue(), isEmpty);
  });
}

class _Delayer implements SyncDelayPort {
  @override
  Future<void> delay(Duration duration) async {}
}

class _Refresher implements AccessTokenRefresher {
  int calls = 0;

  @override
  Future<String> refreshAccessToken() async {
    calls++;
    return 'new-tok';
  }
}

class _Sessions implements SessionRepository {
  Session? _session = Session(
    userId: 'u1',
    email: 'e@e.com',
    fullName: 'U',
    role: UserRole.operario,
    token: 'tok',
    refreshToken: 'ref',
    lastAccessedAt: DateTime(2026, 1, 1),
  );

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
