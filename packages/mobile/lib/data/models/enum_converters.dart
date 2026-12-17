import '../../domain/models/enums.dart';

/// Converters enum de dominio ↔ texto persistido en las `TextColumn` de drift.
///
/// Única fuente de verdad del texto que se guarda en SQLite. El texto es
/// explícito y no depende de los nombres Dart de las constantes: renombrar una
/// constante no cambia lo persistido. Nunca uses `.name` ni `values.byName`
/// para persistir o consultar. `fromText` lanza [ArgumentError] ante un texto
/// desconocido. No se usan `TypeConverter` de drift: las columnas son `text()`
/// y el mapeo ocurre en los mappers de `data/models/`. El texto enviado al
/// backend vive en `enum_wire_mapper.dart`.

Never _unknownText(String value) =>
    throw ArgumentError.value(value, 'name', 'No enum value with that name');

// ─── DailyReportStatus ────────────────────────────────────────────────────────

String dailyReportStatusToText(DailyReportStatus value) => switch (value) {
      DailyReportStatus.pendingApproval => 'PENDING_APPROVAL',
      DailyReportStatus.approved => 'APPROVED',
      DailyReportStatus.rejected => 'REJECTED',
    };

DailyReportStatus dailyReportStatusFromText(String value) => switch (value) {
      'PENDING_APPROVAL' => DailyReportStatus.pendingApproval,
      'APPROVED' => DailyReportStatus.approved,
      'REJECTED' => DailyReportStatus.rejected,
      _ => _unknownText(value),
    };

// ─── TaskStatus ───────────────────────────────────────────────────────────────

String taskStatusToText(TaskStatus value) => switch (value) {
      TaskStatus.pending => 'PENDING',
      TaskStatus.inProgress => 'IN_PROGRESS',
      TaskStatus.completed => 'COMPLETED',
      TaskStatus.cancelled => 'CANCELLED',
    };

TaskStatus taskStatusFromText(String value) => switch (value) {
      'PENDING' => TaskStatus.pending,
      'IN_PROGRESS' => TaskStatus.inProgress,
      'COMPLETED' => TaskStatus.completed,
      'CANCELLED' => TaskStatus.cancelled,
      _ => _unknownText(value),
    };

// ─── ReceptionStatus ──────────────────────────────────────────────────────────

String receptionStatusToText(ReceptionStatus value) => switch (value) {
      ReceptionStatus.pendingValidation => 'PENDING_VALIDATION',
      ReceptionStatus.validated => 'VALIDATED',
      ReceptionStatus.rejected => 'REJECTED',
    };

ReceptionStatus receptionStatusFromText(String value) => switch (value) {
      'PENDING_VALIDATION' => ReceptionStatus.pendingValidation,
      'VALIDATED' => ReceptionStatus.validated,
      'REJECTED' => ReceptionStatus.rejected,
      _ => _unknownText(value),
    };

// ─── MachineActivityType ──────────────────────────────────────────────────────

String machineActivityTypeToText(MachineActivityType value) => switch (value) {
      MachineActivityType.fuel => 'FUEL',
      MachineActivityType.maintenance => 'MAINTENANCE',
      MachineActivityType.repair => 'REPAIR',
      MachineActivityType.fieldUsage => 'FIELD_USAGE',
    };

MachineActivityType machineActivityTypeFromText(String value) =>
    switch (value) {
      'FUEL' => MachineActivityType.fuel,
      'MAINTENANCE' => MachineActivityType.maintenance,
      'REPAIR' => MachineActivityType.repair,
      'FIELD_USAGE' => MachineActivityType.fieldUsage,
      _ => _unknownText(value),
    };

// ─── MachineStatus ────────────────────────────────────────────────────────────

String machineStatusToText(MachineStatus value) => switch (value) {
      MachineStatus.active => 'ACTIVE',
      MachineStatus.maintenance => 'MAINTENANCE',
      MachineStatus.outOfService => 'OUT_OF_SERVICE',
    };

MachineStatus machineStatusFromText(String value) => switch (value) {
      'ACTIVE' => MachineStatus.active,
      'MAINTENANCE' => MachineStatus.maintenance,
      'OUT_OF_SERVICE' => MachineStatus.outOfService,
      _ => _unknownText(value),
    };

// ─── PhotoEntityType ──────────────────────────────────────────────────────────

String photoEntityTypeToText(PhotoEntityType value) => switch (value) {
      PhotoEntityType.dailyReport => 'DAILY_REPORT',
      PhotoEntityType.reception => 'RECEPTION',
    };

PhotoEntityType photoEntityTypeFromText(String value) => switch (value) {
      'DAILY_REPORT' => PhotoEntityType.dailyReport,
      'RECEPTION' => PhotoEntityType.reception,
      _ => _unknownText(value),
    };

// ─── SyncOperation ────────────────────────────────────────────────────────────

String syncOperationToText(SyncOperation value) => switch (value) {
      SyncOperation.create => 'CREATE',
      SyncOperation.update => 'UPDATE',
      SyncOperation.delete => 'DELETE',
    };

SyncOperation syncOperationFromText(String value) => switch (value) {
      'CREATE' => SyncOperation.create,
      'UPDATE' => SyncOperation.update,
      'DELETE' => SyncOperation.delete,
      _ => _unknownText(value),
    };

// ─── SyncStatus ───────────────────────────────────────────────────────────────

String syncStatusToText(SyncStatus value) => switch (value) {
      SyncStatus.pending => 'PENDING',
      SyncStatus.processing => 'PROCESSING',
      SyncStatus.done => 'DONE',
      SyncStatus.failed => 'FAILED',
    };

SyncStatus syncStatusFromText(String value) => switch (value) {
      'PENDING' => SyncStatus.pending,
      'PROCESSING' => SyncStatus.processing,
      'DONE' => SyncStatus.done,
      'FAILED' => SyncStatus.failed,
      _ => _unknownText(value),
    };
