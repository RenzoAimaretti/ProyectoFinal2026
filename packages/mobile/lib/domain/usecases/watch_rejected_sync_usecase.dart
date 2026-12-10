import 'dart:async';

import '../models/rejected_sync_item.dart';
import '../repositories/rejected_sync_repository.dart';

/// Lists the records the server rejected.
class WatchRejectedSyncUseCase {
  WatchRejectedSyncUseCase(this._repository);

  final RejectedSyncRepository _repository;

  Stream<List<RejectedSyncItem>> execute() => _repository.watchRejected();
}
