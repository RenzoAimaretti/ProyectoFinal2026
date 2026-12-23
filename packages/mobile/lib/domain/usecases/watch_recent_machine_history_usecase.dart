import '../models/machine_history_entry.dart';
import '../repositories/unsent_record_reader.dart';
import '../services/clock.dart';
import '../services/combine_latest.dart';
import 'list_machine_history_usecase.dart';

/// Machinery records of the last [days] days made on this phone. The full
/// history lives in the web; nothing is deleted here.
///
/// An older record the server does not have yet, or rejected, stays in the
/// list so the operator does not lose sight of it.
class WatchRecentMachineHistoryUseCase {
  const WatchRecentMachineHistoryUseCase(
    this._history,
    this._unsent,
    this._clock,
  );

  static const days = 30;

  final ListMachineHistoryUseCase _history;
  final UnsentRecordReader _unsent;
  final Clock _clock;

  Stream<List<MachineHistoryEntry>> watchByCompany(String? companyId) {
    return combineLatest2(
      _history.watchByCompany(companyId),
      _unsent.watchUnsentIds(),
      (entries, unsentIds) {
        final now = _clock.now();
        final from = DateTime(now.year, now.month, now.day - days);
        return [
          for (final entry in entries)
            if (!entry.date.isBefore(from) || unsentIds.contains(entry.id))
              entry,
        ];
      },
    );
  }
}
