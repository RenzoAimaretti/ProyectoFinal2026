/// Usage of a machine since its last maintenance, against the limits of its
/// type (R021). The backend computes it; the phone keeps the last download.
class MachineServiceCounter {
  const MachineServiceCounter({
    required this.machineId,
    required this.companyId,
    required this.machineName,
    required this.hours,
    required this.hectares,
    required this.updatedAt,
    this.hoursLimit,
    this.hectaresLimit,
    this.lastServiceDay,
  });

  final String machineId;
  final String companyId;
  final String machineName;
  final double hours;
  final double hectares;
  final double? hoursLimit;
  final double? hectaresLimit;

  /// Day of the last maintenance at midnight, or null when it had none.
  final DateTime? lastServiceDay;

  /// When the phone downloaded these values.
  final DateTime updatedAt;
}
