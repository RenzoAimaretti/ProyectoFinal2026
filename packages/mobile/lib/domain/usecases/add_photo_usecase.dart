import 'dart:async';

import '../errors.dart';
import '../models/enums.dart';
import '../models/photo.dart';
import '../repositories/photo_repository.dart';
import '../repositories/photo_storage_repository.dart';

/// CUU05/06: adjunta una foto a una entidad.
///
/// Copia el archivo fuente a app-docs (puerto de storage, sin plugins de
/// Flutter en el dominio) y persiste la fila `Photo`. Bloquea la 6.ª foto por
/// entidad (R008). El `id` se asigna en el adaptador drift al insertar; la
/// fila persistida se refleja vía `PhotoRepository.watchByEntity`.
class AddPhotoUseCase {
  AddPhotoUseCase(this._photoRepository, this._storage);

  static const int maxPhotosPerEntity = 5;

  final PhotoRepository _photoRepository;
  final PhotoStorageRepository _storage;

  Future<Photo> execute({
    required PhotoEntityType entityType,
    required String entityId,
    required String sourcePath,
    int orderIndex = 0,
  }) async {
    // R008: máximo 5 fotos por entidad.
    final current = await _photoRepository.countByEntity(entityType, entityId);
    if (current >= maxPhotosPerEntity) {
      throw MaxPhotosExceededException(entityType, entityId);
    }

    final storedPath = await _storage.copyToAppDocs(sourcePath);
    final photo = Photo(
      entityType: entityType,
      entityId: entityId,
      localPath: storedPath,
      orderIndex: orderIndex,
    );
    try {
      await _photoRepository.add(photo);
    } catch (_) {
      // H41: a copy without its row would never be cleaned up.
      await _discard([storedPath]);
      rethrow;
    }
    return photo;
  }

  /// Saves a new entity together with its photos (R008, H40).
  ///
  /// Copies [sourcePaths] to app storage first, then calls [saveOwner] with
  /// the stored paths, in the same order; [saveOwner] must write the entity
  /// and its photo rows in one transaction. If a copy or [saveOwner] fails,
  /// every file copied here is deleted and the error is rethrown, so a failed
  /// save leaves nothing behind and can simply be retried.
  Future<T> attachToNewEntity<T>({
    required PhotoEntityType entityType,
    required List<String> sourcePaths,
    required Future<T> Function(List<String> storedPaths) saveOwner,
  }) async {
    if (sourcePaths.length > maxPhotosPerEntity) {
      // The entity has no id yet.
      throw MaxPhotosExceededException(entityType, 'new');
    }

    final storedPaths = <String>[];
    try {
      for (final sourcePath in sourcePaths) {
        storedPaths.add(await _storage.copyToAppDocs(sourcePath));
      }
      return await saveOwner(List.unmodifiable(storedPaths));
    } catch (_) {
      await _discard(storedPaths);
      rethrow;
    }
  }

  /// Best-effort cleanup: a failed delete must not hide the original error.
  Future<void> _discard(List<String> storedPaths) async {
    for (final path in storedPaths) {
      try {
        await _storage.deleteFile(path);
      } catch (_) {
        // The original failure is the one the caller needs to see.
      }
    }
  }
}
