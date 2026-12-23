import '../../domain/models/enums.dart';

/// Boundary mapper de enums EN (móvil) ↔ ES (backend) — design §2.5.
///
/// Los enums del backend permanecen en español y **nunca** se migran; el mapeo
/// ocurre en el borde de la capa `data`. `toWire` es total (enum cerrado, no
/// falla); `fromWire` devuelve `null` ante valores desconocidos —incluidos los
/// extra del backend que el móvil no modela (`ACTIVIDAD_MAQUINARIA` y
/// `MANTENIMIENTO`)— para que el caller los ignore (spec D).

// ─── DailyReportStatus ────────────────────────────────────────────────────────

String dailyReportStatusToWire(DailyReportStatus e) => switch (e) {
      DailyReportStatus.pendingApproval => 'PENDIENTE_APROBACION',
      DailyReportStatus.approved => 'APROBADO',
      DailyReportStatus.rejected => 'RECHAZADO',
    };

DailyReportStatus? dailyReportStatusFromWire(String value) => switch (value) {
      'PENDIENTE_APROBACION' => DailyReportStatus.pendingApproval,
      'APROBADO' => DailyReportStatus.approved,
      'RECHAZADO' => DailyReportStatus.rejected,
      _ => null,
    };

// ─── ReceptionStatus ──────────────────────────────────────────────────────────

String receptionStatusToWire(ReceptionStatus e) => switch (e) {
      ReceptionStatus.pendingValidation => 'PENDIENTE_VALIDACION',
      ReceptionStatus.validated => 'VALIDADA',
      ReceptionStatus.rejected => 'RECHAZADA',
    };

ReceptionStatus? receptionStatusFromWire(String value) => switch (value) {
      'PENDIENTE_VALIDACION' => ReceptionStatus.pendingValidation,
      'VALIDADA' => ReceptionStatus.validated,
      'RECHAZADA' => ReceptionStatus.rejected,
      _ => null,
    };

// ─── MachineActivityType ──────────────────────────────────────────────────────

String machineActivityTypeToWire(MachineActivityType e) => switch (e) {
      MachineActivityType.fuel => 'COMBUSTIBLE',
      MachineActivityType.maintenance => 'MANTENIMIENTO',
      MachineActivityType.repair => 'REPARACION',
      MachineActivityType.fieldUsage => 'USO_CAMPO',
    };

MachineActivityType? machineActivityTypeFromWire(String value) =>
    switch (value) {
      'COMBUSTIBLE' => MachineActivityType.fuel,
      'MANTENIMIENTO' => MachineActivityType.maintenance,
      'REPARACION' => MachineActivityType.repair,
      'USO_CAMPO' => MachineActivityType.fieldUsage,
      _ => null,
    };

// ─── TaskStatus ───────────────────────────────────────────────────────────────

String taskStatusToWire(TaskStatus e) => switch (e) {
      TaskStatus.pending => 'PENDIENTE',
      TaskStatus.inProgress => 'EN_PROGRESO',
      TaskStatus.completed => 'FINALIZADA',
      TaskStatus.cancelled => 'CANCELADA',
    };

TaskStatus? taskStatusFromWire(String value) => switch (value) {
      'PENDIENTE' => TaskStatus.pending,
      'EN_PROGRESO' => TaskStatus.inProgress,
      'FINALIZADA' => TaskStatus.completed,
      'CANCELADA' => TaskStatus.cancelled,
      _ => null,
    };

// ─── MachineStatus ────────────────────────────────────────────────────────────

String machineStatusToWire(MachineStatus e) => switch (e) {
      MachineStatus.active => 'ACTIVA',
      MachineStatus.maintenance => 'MANTENIMIENTO',
      MachineStatus.outOfService => 'FUERA_SERVICIO',
    };

MachineStatus? machineStatusFromWire(String value) => switch (value) {
      'ACTIVA' => MachineStatus.active,
      'MANTENIMIENTO' => MachineStatus.maintenance,
      'FUERA_SERVICIO' => MachineStatus.outOfService,
      _ => null,
    };

// ─── PhotoEntityType ──────────────────────────────────────────────────────────

String photoEntityTypeToWire(PhotoEntityType e) => switch (e) {
      PhotoEntityType.dailyReport => 'PARTE_DIARIO',
      PhotoEntityType.reception => 'RECEPCION',
    };

PhotoEntityType? photoEntityTypeFromWire(String value) => switch (value) {
      'PARTE_DIARIO' => PhotoEntityType.dailyReport,
      'RECEPCION' => PhotoEntityType.reception,
      // `ACTIVIDAD_MAQUINARIA` existe en el backend pero el móvil no lo modela.
      _ => null,
    };
