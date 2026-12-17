import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/sync/rejected_sync_view_model.dart';
import 'package:mobile/domain/models/rejected_sync_item.dart';
import 'package:mobile/domain/usecases/discard_rejected_sync_usecase.dart';
import 'package:mobile/domain/usecases/retry_rejected_sync_usecase.dart';
import 'package:mobile/domain/usecases/watch_rejected_sync_usecase.dart';

import '../../domain/usecases/fakes.dart';

void main() {
  late FakeRejectedSyncRepository repository;
  late int syncs;
  late RejectedSyncViewModel sut;

  setUp(() {
    repository = FakeRejectedSyncRepository();
    syncs = 0;
    sut = RejectedSyncViewModel(
      watchUseCase: WatchRejectedSyncUseCase(repository),
      retryUseCase: RetryRejectedSyncUseCase(
        repository,
        runSync: () async => syncs++,
      ),
      discardUseCase: DiscardRejectedSyncUseCase(
        repository,
        FakePhotoStorageRepository(),
      ),
    );
  });

  test('items streams the rejected records', () async {
    const item = RejectedSyncItem(
      queueId: 'q-1',
      kind: RejectedSyncKind.reception,
      message: 'Cliente ajeno',
    );
    final next = sut.items.first;

    repository.emit([item]);

    expect(await next, [item]);
  });

  test('retry requeues the record and starts a sync cycle', () async {
    await sut.retry('q-1');

    expect(repository.retried, ['q-1']);
    expect(syncs, 1);
  });

  test('discard deletes the record', () async {
    await sut.discard('q-1');

    expect(repository.discarded, ['q-1']);
  });

  test('kindLabel names each kind in Spanish', () {
    expect(rejectedSyncKindLabel(RejectedSyncKind.dailyReport), 'Parte diario');
    expect(
      rejectedSyncKindLabel(RejectedSyncKind.machineUsage),
      'Uso de maquinaria',
    );
    expect(rejectedSyncKindLabel(RejectedSyncKind.reception), 'Recepción');
    expect(
      rejectedSyncKindLabel(RejectedSyncKind.machineActivity),
      'Actividad de maquinaria',
    );
  });

  test('S8.6: kindLabel names the photo of each record', () {
    expect(
      rejectedSyncKindLabel(RejectedSyncKind.receptionPhoto),
      'Foto de recepción',
    );
    expect(
      rejectedSyncKindLabel(RejectedSyncKind.dailyReportPhoto),
      'Foto de parte diario',
    );
  });

  test('H59: watchRejectedRecordIds streams the ids of rejected records', () async {
    final next = sut.watchRejectedRecordIds().first;

    repository.emit(const [
      RejectedSyncItem(
        queueId: 'q-1',
        kind: RejectedSyncKind.reception,
        recordId: 'rec-1',
      ),
      RejectedSyncItem(queueId: 'q-2', kind: RejectedSyncKind.other),
    ]);

    expect(await next, {'rec-1'});
  });
}
