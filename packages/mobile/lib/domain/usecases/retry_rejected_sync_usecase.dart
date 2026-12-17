import 'dart:async';

import '../repositories/rejected_sync_repository.dart';

/// Sends a rejected record again: puts its row back in the queue and starts a
/// sync cycle right away.
///
/// The cycle is not awaited (it may wait on backoff); a retry does not change
/// the queue size, so the outbox trigger would not start it by itself.
class RetryRejectedSyncUseCase {
  RetryRejectedSyncUseCase(
    this._repository, {
    required Future<void> Function() runSync,
  }) : _runSync = runSync;

  final RejectedSyncRepository _repository;
  final Future<void> Function() _runSync;

  Future<void> execute(String queueId) async {
    await _repository.retry(queueId);
    unawaited(_startSync());
  }

  Future<void> _startSync() async {
    try {
      await _runSync();
    } catch (_) {
      // The row is already PENDING: the next trigger sends it.
    }
  }
}
