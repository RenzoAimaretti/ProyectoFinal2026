import 'enums.dart';

/// Actividad sobre maquinaria (CUU08). Tabla única con campos nullable según
/// `type` (decisión D3); la validación por tipo vive en el use case.
class MachineActivity {
  const MachineActivity({
    this.id,
    this.operatorId,
    required this.machineId,
    required this.type,
    required this.date,
    this.liters,
    this.receipt,
    this.cost,
    this.spareParts,
    this.usageHours,
    this.hectares,
    this.companyId,
    this.observations,
    this.createdAt,
    this.updatedAt,
  });

  final String? id;

  /// Usuario del backend que registró la actividad. `null` solo en filas
  /// previas a la v7 sin sesión al migrar: nunca se sincronizan.
  final String? operatorId;
  final String machineId;
  final MachineActivityType type;
  final DateTime date;

  /// FUEL (R018).
  final double? liters;
  final String? receipt;

  /// MAINTENANCE / REPAIR (R020).
  final double? cost;
  final String? spareParts;

  /// [MachineActivityType.fieldUsage] (R021).
  final double? usageHours;
  final double? hectares;

  /// Firma que asume el costo (R019, obligatorio para FUEL).
  final String? companyId;

  final String? observations;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  /// Copia de la actividad registrada a nombre de [operatorId].
  MachineActivity withOperator(String operatorId) => MachineActivity(
        id: id,
        operatorId: operatorId,
        machineId: machineId,
        type: type,
        date: date,
        liters: liters,
        receipt: receipt,
        cost: cost,
        spareParts: spareParts,
        usageHours: usageHours,
        hectares: hectares,
        companyId: companyId,
        observations: observations,
        createdAt: createdAt,
        updatedAt: updatedAt,
      );
}
