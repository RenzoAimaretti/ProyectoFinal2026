import 'dart:async';

import '../models/rejected_sync_item.dart';

/// Records the server rejected (`FAILED` outbox rows) and the two ways out:
/// send them again or drop them from the device.
abstract class RejectedSyncRepository {
  /// Rejected records, oldest first.
  Stream<List<RejectedSyncItem>> watchRejected();

  /// Number of rejected records.
  Stream<int> watchRejectedCount();

  /// Puts a rejected row back in the queue: `PENDING`, attempts reset and the
  /// error cleared. A row that is not `FAILED` is left untouched.
  Future<void> retry(String queueId);

  /// Deletes, in one transaction, the local record with its items, its photo
  /// rows and their `PHOTO` queue rows, and its own queue row. Returns the
  /// local paths of the deleted photos so the caller can remove the files. A
  /// row that is not `FAILED` is left untouched.
  Future<List<String>> discard(String queueId);
}
