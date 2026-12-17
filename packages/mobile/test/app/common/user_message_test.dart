import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/common/user_message.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';

/// Stand-in for drift's `SqliteException`: same shape of text, with the SQL
/// statement and a device path in it.
class _FakeSqliteException implements Exception {
  @override
  String toString() =>
      'SqliteException(1): while executing, no such table: daily_reports, '
      'SQL logic error (code 1)\n'
      '  Causing statement: INSERT INTO daily_reports ... '
      '/data/user/0/com.agrolify.mobile/app_flutter/agrolify.sqlite';
}

void main() {
  const uuid = '3f1c2b9a-7d4e-4a51-9c0e-2b8f6d1a4e77';

  late List<String?> logged;
  late DebugPrintCallback originalDebugPrint;

  setUp(() {
    logged = [];
    originalDebugPrint = debugPrint;
    debugPrint = (message, {wrapWidth}) => logged.add(message);
  });

  tearDown(() => debugPrint = originalDebugPrint);

  group('H44 — userMessage', () {
    test('a SqliteException-like error shows the generic message, no path', () {
      final message = userMessage(_FakeSqliteException());

      expect(message, genericErrorMessage);
      expect(message, isNot(contains('/data')));
      expect(message, isNot(contains('Sqlite')));
    });

    test('a FileSystemException shows the generic message, no path', () {
      const error = FileSystemException(
        'Cannot copy file',
        '/data/user/0/com.agrolify.mobile/cache/photo.jpg',
      );

      final message = userMessage(error);

      expect(message, genericErrorMessage);
      expect(message, isNot(contains('/data')));
    });

    test('the raw error is logged with debugPrint', () {
      userMessage(_FakeSqliteException());

      expect(logged.join('\n'), contains('no such table: daily_reports'));
    });

    test('MaxPhotosExceededException shows a readable Spanish message', () {
      final message = userMessage(
        MaxPhotosExceededException(PhotoEntityType.DAILY_REPORT, uuid),
      );

      expect(message, 'No se pueden adjuntar más de 5 fotos.');
      expect(message, isNot(contains(uuid)));
      expect(message, isNot(contains('DAILY_REPORT')));
    });

    test('TaskNotFoundException never shows the task id', () {
      final message = userMessage(TaskNotFoundException(uuid));

      expect(message, 'La tarea seleccionada ya no existe.');
    });

    test('InvalidItemQuantityException never shows the input id', () {
      final message = userMessage(
        InvalidItemQuantityException(
          'La cantidad del insumo $uuid debe ser mayor a 0',
        ),
      );

      expect(message, 'Las cantidades de los insumos deben ser mayores a 0');
    });

    test('a known validation error keeps the message users already see', () {
      expect(
        userMessage(const DailyReportWithoutItemsException()),
        'El parte debe tener al menos un insumo consumido',
      );
      expect(
        userMessage(LotWithoutRecipeException(uuid, lotName: 'Lote 4')),
        'Lote 4 no tiene una receta agronómica asociada',
      );
      expect(
        userMessage(
          const InvalidMachineUsageException('Seleccioná la máquina.'),
        ),
        'Seleccioná la máquina.',
      );
    });
  });
}
