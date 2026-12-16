import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/reports/daily_reports_view.dart';
import 'package:mobile/app/reports/daily_reports_view_model.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/usecases/list_daily_reports_usecase.dart';
import 'package:mobile/presentation/components/cards/list_item_tile.dart';

import '../../domain/usecases/fakes.dart';

void main() {
  testWidgets('H16: hectares are shown with a decimal comma (es-AR)', (
    tester,
  ) async {
    final repository = FakeDailyReportRepository();
    await repository.create(
      DailyReport(
        operatorId: 'op-1',
        companyId: 'c-1',
        taskId: 't-1',
        lotId: 'Lote 1',
        laborTypeId: 'Siembra',
        date: DateTime(2026, 6, 15),
        hectares: 1234.5,
        hours: 2,
        status: DailyReportStatus.PENDING_APPROVAL,
      ),
      const [],
    );
    final viewModel = DailyReportsViewModel(
      ListDailyReportsUseCase(repository),
    );
    addTearDown(viewModel.dispose);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DailyReportsView(
            viewModel: viewModel,
            rejectedIds: Stream.value(const {}),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('15/06/2026 · 1.234,5 ha'), findsOneWidget);
  });

  testWidgets('H59: a daily report the server rejected is marked', (
    tester,
  ) async {
    final repository = FakeDailyReportRepository();
    DailyReport report(String lotId) => DailyReport(
      operatorId: 'op-1',
      companyId: 'c-1',
      taskId: 't-1',
      lotId: lotId,
      laborTypeId: 'Siembra',
      date: DateTime(2026, 6, 15),
      hectares: 10,
      hours: 2,
      status: DailyReportStatus.PENDING_APPROVAL,
    );
    final badId = await repository.create(report('Lote 1'), const []);
    await repository.create(report('Lote 2'), const []);
    final viewModel = DailyReportsViewModel(
      ListDailyReportsUseCase(repository),
    );
    addTearDown(viewModel.dispose);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: DailyReportsView(
            viewModel: viewModel,
            rejectedIds: Stream.value({badId}),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final badTile = find.ancestor(
      of: find.text('Lote 1 · Siembra'),
      matching: find.byType(ListItemTile),
    );
    final okTile = find.ancestor(
      of: find.text('Lote 2 · Siembra'),
      matching: find.byType(ListItemTile),
    );
    expect(
      find.descendant(of: badTile, matching: find.text('Error de envío')),
      findsOneWidget,
    );
    expect(
      find.descendant(of: okTile, matching: find.text('Error de envío')),
      findsNothing,
    );
    expect(
      find.descendant(of: okTile, matching: find.text('Pendiente')),
      findsOneWidget,
    );
  });
}
