import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/sync/rejected_sync_view.dart';
import 'package:mobile/app/sync/rejected_sync_view_model.dart';
import 'package:mobile/domain/models/rejected_sync_item.dart';
import 'package:mobile/domain/usecases/discard_rejected_sync_usecase.dart';
import 'package:mobile/domain/usecases/retry_rejected_sync_usecase.dart';
import 'package:mobile/domain/usecases/watch_rejected_sync_usecase.dart';

import '../../domain/usecases/fakes.dart';

void main() {
  late FakeRejectedSyncRepository repository;
  late int syncs;

  final usage = RejectedSyncItem(
    queueId: 'q-usage',
    kind: RejectedSyncKind.machineUsage,
    date: DateTime(2026, 12, 3),
    message: 'La máquina está en mantenimiento o inactiva',
  );
  const activity = RejectedSyncItem(
    queueId: 'q-activity',
    kind: RejectedSyncKind.machineActivity,
    message: 'Sin máquina',
  );

  setUp(() {
    repository = FakeRejectedSyncRepository();
    syncs = 0;
  });

  Future<void> pumpView(WidgetTester tester) async {
    final viewModel = RejectedSyncViewModel(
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
    await tester.pumpWidget(
      MaterialApp(home: RejectedSyncView(viewModel: viewModel)),
    );
    repository.emit([usage, activity]);
    await tester.pumpAndSettle();
  }

  testWidgets(
    'lists each rejected record with its kind, date and server message',
    (tester) async {
      await pumpView(tester);

      expect(find.text('Envíos con error'), findsOneWidget);
      expect(find.text('Uso de maquinaria'), findsOneWidget);
      expect(find.text('03/12/2026'), findsOneWidget);
      expect(
        find.text('La máquina está en mantenimiento o inactiva'),
        findsOneWidget,
      );
      expect(find.text('Actividad de maquinaria'), findsOneWidget);
      expect(find.text('Sin máquina'), findsOneWidget);
    },
  );

  testWidgets('S8.6: a rejected photo is listed as the photo of its record', (
    tester,
  ) async {
    await pumpView(tester);
    repository.emit(const [
      RejectedSyncItem(
        queueId: 'q-photo-1',
        kind: RejectedSyncKind.receptionPhoto,
        message: 'Álbum completo',
      ),
      RejectedSyncItem(
        queueId: 'q-photo-2',
        kind: RejectedSyncKind.dailyReportPhoto,
        message: 'Parte no encontrado',
      ),
    ]);
    await tester.pumpAndSettle();

    expect(find.text('Foto de recepción'), findsOneWidget);
    expect(find.text('Foto de parte diario'), findsOneWidget);
    expect(find.text('Álbum completo'), findsOneWidget);
  });

  testWidgets('with no rejected records shows an empty state', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: RejectedSyncView(
          viewModel: RejectedSyncViewModel(
            watchUseCase: WatchRejectedSyncUseCase(repository),
            retryUseCase: RetryRejectedSyncUseCase(
              repository,
              runSync: () async {},
            ),
            discardUseCase: DiscardRejectedSyncUseCase(
              repository,
              FakePhotoStorageRepository(),
            ),
          ),
        ),
      ),
    );
    repository.emit(const []);
    await tester.pumpAndSettle();

    expect(find.text('No hay envíos con error'), findsOneWidget);
  });

  testWidgets('Reintentar requeues that record and starts a sync cycle', (
    tester,
  ) async {
    await pumpView(tester);

    await tester.tap(find.widgetWithText(TextButton, 'Reintentar').first);
    await tester.pumpAndSettle();

    expect(repository.retried, ['q-usage']);
    expect(syncs, 1);
  });

  testWidgets('Descartar asks for confirmation before deleting the record', (
    tester,
  ) async {
    await pumpView(tester);

    await tester.tap(find.widgetWithText(TextButton, 'Descartar').first);
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
    expect(repository.discarded, isEmpty);

    await tester.tap(find.widgetWithText(TextButton, 'Descartar').last);
    await tester.pumpAndSettle();

    expect(repository.discarded, ['q-usage']);
    expect(find.byType(AlertDialog), findsNothing);
  });

  testWidgets('cancelling the confirmation keeps the record', (tester) async {
    await pumpView(tester);

    await tester.tap(find.widgetWithText(TextButton, 'Descartar').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancelar'));
    await tester.pumpAndSettle();

    expect(repository.discarded, isEmpty);
    expect(find.byType(AlertDialog), findsNothing);
  });

  testWidgets('a failed Descartar tells the user and keeps the record', (
    tester,
  ) async {
    repository.discardError = StateError('disk full');
    await pumpView(tester);

    await tester.tap(find.widgetWithText(TextButton, 'Descartar').first);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(TextButton, 'Descartar').last);
    await tester.pumpAndSettle();

    expect(find.text('No se pudo descartar el registro'), findsOneWidget);
    expect(find.text('Registro descartado'), findsNothing);
    expect(repository.discarded, isEmpty);
  });

  group('H60 — the discard warning mentions photos only when they exist', () {
    Future<String> discardText(
      WidgetTester tester,
      RejectedSyncItem item,
    ) async {
      await pumpView(tester);
      repository.emit([item]);
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(TextButton, 'Descartar').first);
      await tester.pumpAndSettle();
      final dialog = tester.widget<AlertDialog>(find.byType(AlertDialog));
      return (dialog.content! as Text).data!;
    }

    for (final kind in [
      RejectedSyncKind.machineUsage,
      RejectedSyncKind.machineActivity,
      RejectedSyncKind.receptionPhoto,
      RejectedSyncKind.dailyReportPhoto,
    ]) {
      testWidgets('a ${kind.name} has no photos to delete', (tester) async {
        final text = await discardText(
          tester,
          RejectedSyncItem(queueId: 'q', kind: kind),
        );

        expect(text, isNot(contains('fotos')));
        expect(text, contains('No se puede deshacer.'));
      });
    }

    for (final kind in [
      RejectedSyncKind.dailyReport,
      RejectedSyncKind.reception,
    ]) {
      testWidgets('a ${kind.name} warns that its photos go too', (
        tester,
      ) async {
        final text = await discardText(
          tester,
          RejectedSyncItem(queueId: 'q', kind: kind),
        );

        expect(text, contains('con sus fotos'));
      });
    }
  });

  testWidgets('H59: two rejected usages show which machine and task each is', (
    tester,
  ) async {
    final viewModel = RejectedSyncViewModel(
      watchUseCase: WatchRejectedSyncUseCase(repository),
      retryUseCase: RetryRejectedSyncUseCase(repository, runSync: () async {}),
      discardUseCase: DiscardRejectedSyncUseCase(
        repository,
        FakePhotoStorageRepository(),
      ),
    );
    await tester.pumpWidget(
      MaterialApp(home: RejectedSyncView(viewModel: viewModel)),
    );
    repository.emit([
      RejectedSyncItem(
        queueId: 'q-1',
        kind: RejectedSyncKind.machineUsage,
        recordId: 'usage-1',
        detail: 'Agrale 4100 · Siembra · Lote 4',
        date: DateTime(2026, 12, 3),
        message: 'La máquina está en mantenimiento o inactiva',
      ),
      RejectedSyncItem(
        queueId: 'q-2',
        kind: RejectedSyncKind.machineUsage,
        recordId: 'usage-2',
        detail: 'John Deere 6110 · Cosecha · Lote 7',
        date: DateTime(2026, 12, 3),
        message: 'La máquina está en mantenimiento o inactiva',
      ),
    ]);
    await tester.pumpAndSettle();

    expect(find.text('Agrale 4100 · Siembra · Lote 4'), findsOneWidget);
    expect(find.text('John Deere 6110 · Cosecha · Lote 7'), findsOneWidget);
  });
}
