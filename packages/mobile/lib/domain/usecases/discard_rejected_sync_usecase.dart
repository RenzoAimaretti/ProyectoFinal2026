import 'dart:async';

import '../repositories/photo_storage_repository.dart';
import '../repositories/rejected_sync_repository.dart';

/// Drops a rejected record from the device: the repository deletes the record,
/// its items, photos and queue rows in one transaction; then the photo files
/// are removed best effort (a leftover file must not undo the discard).
class DiscardRejectedSyncUseCase {
  DiscardRejectedSyncUseCase(this._repository, this._storage);

  final RejectedSyncRepository _repository;
  final PhotoStorageRepository _storage;

  Future<void> execute(String queueId) async {
    final photoPaths = await _repository.discard(queueId);
    for (final path in photoPaths) {
      try {
        await _storage.deleteFile(path);
      } catch (_) {
        // Best effort: the record is already gone.
      }
    }
  }
}
