import '../models/machine_service_counter.dart';
import '../models/machine_usage.dart';
import '../models/maintenance_notice.dart';
import '../repositories/machine_service_counter_repository.dart';
import '../repositories/machine_usage_repository.dart';
import '../repositories/unsent_record_reader.dart';
import '../services/combine_latest.dart';

/// The machines at or near a maintenance limit (R021), for the operator.
///
/// It works offline: the last downloaded counter plus the usage recorded on
/// this phone that is still waiting to be sent. A usage the server rejected
/// does not add, because it may never count.
class WatchMaintenanceNoticesUseCase {
  const WatchMaintenanceNoticesUseCase(
    this._counters,
    this._usages,
    this._unsent,
  );

  /// Share of a limit that already deserves a notice, the same as the web.
  static const _nearShare = 0.9;

  final MachineServiceCounterRepository _counters;
  final MachineUsageRepository _usages;
  final UnsentRecordReader _unsent;

  /// Notices of [companyId] (every firm when null): reached limits first,
  /// then by machine name.
  Stream<List<MaintenanceNotice>> watchByCompany(String? companyId) {
    final waitingUsages = combineLatest2(
      _usages.watchAll(),
      _unsent.watchWaitingIds(),
      (usages, ids) => [
        for (final usage in usages)
          if (ids.contains(usage.id)) usage,
      ],
    );
    return combineLatest2(_counters.watchAll(), waitingUsages, (
      counters,
      waiting,
    ) {
      final notices = [
        for (final counter in counters)
          if (companyId == null || counter.companyId == companyId)
            ?_notice(counter, waiting),
      ];
      return notices..sort((a, b) {
        if (a.reached != b.reached) return a.reached ? -1 : 1;
        return a.machineName.compareTo(b.machineName);
      });
    });
  }

  MaintenanceNotice? _notice(
    MachineServiceCounter counter,
    List<MachineUsage> waiting,
  ) {
    var hours = counter.hours;
    var hectares = counter.hectares;
    for (final usage in waiting) {
      if (usage.machineId != counter.machineId) continue;
      if (!_isAfterService(usage.workDate, counter.lastServiceDay)) continue;
      hours += usage.usageHours ?? 0;
      hectares += usage.hectares ?? 0;
    }
    final limits = [
      ?_limit(UsageUnit.hours, hours, counter.hoursLimit),
      ?_limit(UsageUnit.hectares, hectares, counter.hectaresLimit),
    ];
    if (limits.isEmpty) return null;
    return MaintenanceNotice(
      machineId: counter.machineId,
      machineName: counter.machineName,
      limits: limits,
      updatedAt: counter.updatedAt,
    );
  }

  /// Usage on the day of the service counts as previous to it, like the
  /// backend does.
  bool _isAfterService(DateTime workDate, DateTime? serviceDay) {
    if (serviceDay == null) return true;
    final day = DateTime(workDate.year, workDate.month, workDate.day);
    return day.isAfter(serviceDay);
  }

  MaintenanceLimit? _limit(UsageUnit unit, double used, double? limit) {
    if (limit == null || limit <= 0 || used < limit * _nearShare) return null;
    return MaintenanceLimit(unit: unit, used: used, limit: limit);
  }
}
