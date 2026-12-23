/// What a maintenance limit measures.
enum UsageUnit { hours, hectares }

/// A limit that a machine reached or is about to reach.
class MaintenanceLimit {
  const MaintenanceLimit({
    required this.unit,
    required this.used,
    required this.limit,
  });

  final UsageUnit unit;

  /// Usage since the last maintenance.
  final double used;
  final double limit;

  bool get reached => used >= limit;
}

/// A machine that needs maintenance, or will soon (R021).
class MaintenanceNotice {
  const MaintenanceNotice({
    required this.machineId,
    required this.machineName,
    required this.limits,
    required this.updatedAt,
  });

  final String machineId;
  final String machineName;

  /// Never empty.
  final List<MaintenanceLimit> limits;

  /// When the phone downloaded the counter behind this notice.
  final DateTime updatedAt;

  bool get reached => limits.any((limit) => limit.reached);
}
