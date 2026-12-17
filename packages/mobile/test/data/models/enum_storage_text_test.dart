import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/models/enum_converters.dart';
import 'package:mobile/domain/models/enums.dart';

/// Characterization test (H7): pins the exact text each enum constant is
/// stored as in SQLite, independent of the Dart constant names. The texts are
/// listed in declaration order, so this test needs no change when constants
/// are renamed.
void main() {
  void pinStorageText<T>({
    required List<T> values,
    required String Function(T) toText,
    required T Function(String) fromText,
    required List<String> texts,
  }) {
    expect(values.map(toText).toList(), texts);
    expect(texts.map(fromText).toList(), values);
    for (final unknown in [
      '',
      'UNKNOWN',
      ...texts.map((t) => t.toLowerCase()),
      ...texts.map((t) => ' $t'),
    ]) {
      expect(
        () => fromText(unknown),
        throwsArgumentError,
        reason: 'unknown text "$unknown" must be rejected',
      );
    }
  }

  test('DailyReportStatus stored text', () {
    pinStorageText(
      values: DailyReportStatus.values,
      toText: dailyReportStatusToText,
      fromText: dailyReportStatusFromText,
      texts: ['PENDING_APPROVAL', 'APPROVED', 'REJECTED'],
    );
    expect(() => dailyReportStatusFromText('pendingApproval'),
        throwsArgumentError);
  });

  test('TaskStatus stored text', () {
    pinStorageText(
      values: TaskStatus.values,
      toText: taskStatusToText,
      fromText: taskStatusFromText,
      texts: ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
    );
    expect(() => taskStatusFromText('inProgress'), throwsArgumentError);
  });

  test('ReceptionStatus stored text', () {
    pinStorageText(
      values: ReceptionStatus.values,
      toText: receptionStatusToText,
      fromText: receptionStatusFromText,
      texts: ['PENDING_VALIDATION', 'VALIDATED', 'REJECTED'],
    );
    expect(() => receptionStatusFromText('pendingValidation'),
        throwsArgumentError);
  });

  test('MachineActivityType stored text', () {
    pinStorageText(
      values: MachineActivityType.values,
      toText: machineActivityTypeToText,
      fromText: machineActivityTypeFromText,
      texts: ['FUEL', 'MAINTENANCE', 'REPAIR', 'FIELD_USAGE'],
    );
    expect(() => machineActivityTypeFromText('fieldUsage'),
        throwsArgumentError);
  });

  test('MachineStatus stored text', () {
    pinStorageText(
      values: MachineStatus.values,
      toText: machineStatusToText,
      fromText: machineStatusFromText,
      texts: ['ACTIVE', 'MAINTENANCE', 'OUT_OF_SERVICE'],
    );
    expect(() => machineStatusFromText('outOfService'), throwsArgumentError);
  });

  test('PhotoEntityType stored text', () {
    pinStorageText(
      values: PhotoEntityType.values,
      toText: photoEntityTypeToText,
      fromText: photoEntityTypeFromText,
      texts: ['DAILY_REPORT', 'RECEPTION'],
    );
    expect(() => photoEntityTypeFromText('dailyReport'), throwsArgumentError);
  });

  test('SyncOperation stored text', () {
    pinStorageText(
      values: SyncOperation.values,
      toText: syncOperationToText,
      fromText: syncOperationFromText,
      texts: ['CREATE', 'UPDATE', 'DELETE'],
    );
  });

  test('SyncStatus stored text', () {
    pinStorageText(
      values: SyncStatus.values,
      toText: syncStatusToText,
      fromText: syncStatusFromText,
      texts: ['PENDING', 'PROCESSING', 'DONE', 'FAILED'],
    );
  });
}
