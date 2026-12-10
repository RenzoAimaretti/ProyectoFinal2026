import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/models/rejected_sync_item.dart';
import 'package:mobile/domain/usecases/discard_rejected_sync_usecase.dart';
import 'package:mobile/domain/usecases/retry_rejected_sync_usecase.dart';
import 'package:mobile/domain/usecases/watch_rejected_sync_usecase.dart';

import 'fakes.dart';

/// Storage whose first delete fails, to prove the cleanup is best effort.
class _FlakyPhotoStorage extends FakePhotoStorageRepository {
  bool failed = false;

  @override
  Future<void> deleteFile(String storedPath) async {
    if (!failed) {
      failed = true;
      throw Exception('file locked');
    }
    await super.deleteFile(storedPath);
  }
}

void main() {
  late FakeRejectedSyncRepository repository;

  setUp(() => repository = FakeRejectedSyncRepository());

  test('WatchRejectedSyncUseCase streams the rejected records', () async {
    final item = RejectedSyncItem(
      queueId: 'q-1',
      kind: RejectedSyncKind.machineUsage,
      date: DateTime.utc(2026, 12, 3),
      message: 'Rechazado',
    );
    final next = WatchRejectedSyncUseCase(repository).execute().first;

    repository.emit([item]);

    expect(await next, [item]);
  });

  test(
    'RetryRejectedSyncUseCase requeues the row and then starts a sync cycle',
    () async {
      final events = <String>[];
      final sut = RetryRejectedSyncUseCase(
        repository,
        runSync: () async {
          events.add('sync after ${repository.retried}');
        },
      );

      await sut.execute('q-1');

      expect(repository.retried, ['q-1']);
      expect(events, ['sync after [q-1]']);
    },
  );

  test(
    'RetryRejectedSyncUseCase does not fail when the sync cycle fails',
    () async {
      final sut = RetryRejectedSyncUseCase(
        repository,
        runSync: () async => throw Exception('sin red'),
      );

      await sut.execute('q-1');

      expect(repository.retried, ['q-1']);
    },
  );

  test(
    'DiscardRejectedSyncUseCase deletes the record and then its photo files',
    () async {
      final storage = FakePhotoStorageRepository();
      repository.photoPathsByQueueId['q-1'] = ['/a.jpg', '/b.jpg'];

      await DiscardRejectedSyncUseCase(repository, storage).execute('q-1');

      expect(repository.discarded, ['q-1']);
      expect(storage.deletedPaths, ['/a.jpg', '/b.jpg']);
    },
  );

  test(
    'DiscardRejectedSyncUseCase keeps deleting files when one delete fails',
    () async {
      final storage = _FlakyPhotoStorage();
      repository.photoPathsByQueueId['q-1'] = ['/a.jpg', '/b.jpg'];

      await DiscardRejectedSyncUseCase(repository, storage).execute('q-1');

      expect(repository.discarded, ['q-1']);
      expect(storage.deletedPaths, ['/b.jpg']);
    },
  );
}
