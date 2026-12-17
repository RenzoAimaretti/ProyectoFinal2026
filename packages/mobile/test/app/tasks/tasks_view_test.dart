import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/tasks/tasks_view.dart';
import 'package:mobile/app/tasks/tasks_view_model.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/task.dart';
import 'package:mobile/domain/usecases/list_assigned_tasks_usecase.dart';
import 'package:mobile/presentation/components/cards/list_item_tile.dart';

import '../ux_fakes.dart';

Widget _buildTestable(TasksViewModel vm, {String operatorId = 'op-1'}) {
  return MaterialApp(
    theme: AppTheme.lightTheme,
    home: Scaffold(
      body: TasksView(viewModel: vm, operatorId: operatorId, onLoadTask: (_) {}),
    ),
  );
}

void main() {
  late CountingTaskReader taskReader;
  late TasksViewModel viewModel;

  setUp(() {
    taskReader = CountingTaskReader();
    viewModel = TasksViewModel(ListAssignedTasksUseCase(taskReader), taskReader);
  });

  group('CUU08 — TasksView', () {
    testWidgets('H10: shows the status once, as the badge', (tester) async {
      taskReader.seed(
        const Task(
          id: 'task-1',
          lotId: 'lot-1',
          laborTypeId: 'labor-1',
          status: TaskStatus.PENDING,
          lotName: 'Lote N°4',
          laborTypeName: 'Pulverización',
        ),
      );

      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      expect(find.text('Pendiente'), findsOneWidget);
    });

    testWidgets('H10: the title is the labor and the subtitle the lot', (
      tester,
    ) async {
      taskReader.seed(
        const Task(
          id: '00000000-0000-4000-8000-000000000143',
          lotId: '00000000-0000-4000-8000-000000000140',
          laborTypeId: '00000000-0000-4000-8000-000000000120',
          status: TaskStatus.IN_PROGRESS,
          lotName: 'Lote N°4',
          laborTypeName: 'Pulverización',
        ),
      );

      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      final tile = tester.widget<ListItemTile>(find.byType(ListItemTile));
      expect((tile.title as Text).data, 'Pulverización');
      expect((tile.subtitle as Text?)?.data, 'Lote N°4');
      expect(find.text('En curso'), findsOneWidget);
      expect(find.textContaining('00000000-0000'), findsNothing);
    });

    testWidgets('H10: without names the title falls back to a short id', (
      tester,
    ) async {
      taskReader.seed(
        const Task(
          id: 'abcdef1234567890',
          lotId: 'lot-1',
          laborTypeId: 'labor-1',
          status: TaskStatus.PENDING,
        ),
      );

      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      final tile = tester.widget<ListItemTile>(find.byType(ListItemTile));
      expect((tile.title as Text).data, 'Tarea abcdef12');
      expect(tile.subtitle, isNull);
    });

    testWidgets('sin tareas asignadas muestra el estado vacío', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      expect(find.text('No tenés tareas asignadas'), findsOneWidget);
    });

    testWidgets('H14: no "Cargar sobre otra tarea" action on the list', (
      tester,
    ) async {
      taskReader.seed(
        const Task(
          id: 'task-1',
          lotId: 'lot-1',
          laborTypeId: 'labor-1',
          status: TaskStatus.PENDING,
        ),
      );

      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      expect(find.text('Cargar sobre otra tarea'), findsNothing);
    });

    testWidgets('showTaskPickerSheet opens "Seleccionar tarea"', (
      tester,
    ) async {
      taskReader.seed(
        const Task(
          id: 'task-1',
          lotId: 'lot-1',
          laborTypeId: 'labor-1',
          status: TaskStatus.PENDING,
          laborTypeName: 'Siembra',
        ),
      );
      Task? picked;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => showTaskPickerSheet(
                  context: context,
                  viewModel: viewModel,
                  onSelected: (task) => picked = task,
                ),
                child: const Text('Abrir'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Abrir'));
      await tester.pumpAndSettle();
      expect(find.text('Seleccionar tarea'), findsOneWidget);

      await tester.tap(find.text('Siembra'));
      await tester.pumpAndSettle();
      expect(picked?.id, 'task-1');
    });

    testWidgets('H52: rebuilding the view does not reopen the task stream', (
      tester,
    ) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      expect(taskReader.assignedCalls, 1);
    });

    testWidgets('H52: a new operator opens a new stream', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();
      await tester.pumpWidget(_buildTestable(viewModel, operatorId: 'op-2'));
      await tester.pumpAndSettle();

      expect(taskReader.assignedCalls, 2);
    });

    testWidgets('H69: the empty state fits a short surface without overflow', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Scaffold(
            body: SizedBox(
              height: 140,
              child: TasksView(
                viewModel: viewModel,
                operatorId: 'op-1',
                onLoadTask: (_) {},
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.text('No tenés tareas asignadas'), findsOneWidget);
    });
  });
}
