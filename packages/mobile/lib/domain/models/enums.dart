/// Enums de dominio.
///
/// Los nombres de las constantes son identificadores Dart y no forman parte de
/// ningún contrato: el texto persistido en SQLite vive en
/// `data/models/enum_converters.dart` y el texto enviado al backend en
/// `data/models/enum_wire_mapper.dart`. Nunca uses `.name` para persistir.
library;

enum DailyReportStatus {
  pendingApproval,
  approved,
  rejected,
}

enum TaskStatus {
  pending,
  inProgress,
  completed,
  cancelled,
}

enum ReceptionStatus {
  pendingValidation,
  validated,
  rejected,
}

enum MachineActivityType {
  fuel,
  maintenance,
  repair,
  fieldUsage,
}

enum MachineStatus {
  active,
  maintenance,
  outOfService,
}

enum PhotoEntityType {
  dailyReport,
  reception,
}

enum SyncOperation {
  create,
  update,
  delete,
}

enum SyncStatus {
  pending,
  processing,
  done,
  failed,
}

/// Roles de usuario.
///
/// El backend envía el rol como texto plano (sin catálogo cerrado garantizado
/// en el contrato), por lo que el dominio lo conserva como `String` y expone
/// las constantes conocidas para comparaciones legibles. Se evita un enum
/// cerrado que rompería ante un valor nuevo del backend.
abstract final class UserRole {
  static const String admin = 'ADMIN';
  static const String operario = 'OPERARIO';
  static const String supervisor = 'SUPERVISOR';
}
