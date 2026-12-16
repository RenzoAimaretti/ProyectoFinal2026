import 'dart:io';

import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:uuid/uuid.dart';

import '../../domain/repositories/photo_storage_repository.dart';

/// Almacenamiento físico de fotos en `<app-docs>/photos/` usando
/// `path_provider` + `path`. Implementa [PhotoStorageRepository] (design §6.2)
/// y [PhotoFilesCleaner] (logout, H41, H74).
class PathProviderPhotoStorageRepository
    implements PhotoStorageRepository, PhotoFilesCleaner {
  /// [documentsDirectory] defaults to the app documents directory and
  /// [temporaryDirectory] to the app cache directory, where image_picker
  /// writes the photos it returns; tests pass temporary ones.
  ///
  /// [sweepsPickerCache] defaults to true only on Android and iOS, where the
  /// temporary directory belongs to the app. On desktop it is the shared
  /// system temp folder, so logout must not delete images there (H74).
  PathProviderPhotoStorageRepository({
    Future<Directory> Function()? documentsDirectory,
    Future<Directory> Function()? temporaryDirectory,
    bool? sweepsPickerCache,
  }) : _documentsDirectory =
           documentsDirectory ?? getApplicationDocumentsDirectory,
       _temporaryDirectory = temporaryDirectory ?? getTemporaryDirectory,
       _sweepsPickerCache =
           sweepsPickerCache ?? (Platform.isAndroid || Platform.isIOS);

  /// Extensions of the image files image_picker leaves in the cache folder.
  static const _pickedImageExtensions = {
    '.jpg',
    '.jpeg',
    '.png',
    '.gif',
    '.webp',
    '.heic',
    '.heif',
    '.bmp',
  };

  final Future<Directory> Function() _documentsDirectory;
  final Future<Directory> Function() _temporaryDirectory;
  final bool _sweepsPickerCache;

  Future<Directory> _photosDirectory() async {
    final docs = await _documentsDirectory();
    return Directory(p.join(docs.path, 'photos'));
  }

  @override
  Future<String> copyToAppDocs(String sourcePath) async {
    final photos = await _photosDirectory();
    final extension = p.extension(sourcePath);
    final fileName = '${const Uuid().v4()}$extension';
    final destPath = p.join(photos.path, fileName);

    await photos.create(recursive: true);
    await File(sourcePath).copy(destPath);
    return destPath;
  }

  @override
  Future<void> deleteFile(String storedPath) async {
    final file = File(storedPath);
    if (await file.exists()) {
      await file.delete();
    }
  }

  /// Deletes the whole `<app-docs>/photos/` folder ([copyToAppDocs] creates
  /// it again for the next photo) and every image left in the cache folder.
  ///
  /// image_picker writes each picked photo to the cache folder and nothing
  /// deletes it there: [copyToAppDocs] keeps the source so a failed save can
  /// be retried with it, and a photo picked for a form that was never saved
  /// stays too (H74). Only image files go; whatever else other code keeps in
  /// the cache (sqlite temporary files, for example) stays.
  @override
  Future<void> deleteAll() async {
    final photos = await _photosDirectory();
    if (await photos.exists()) {
      await photos.delete(recursive: true);
    }

    if (!_sweepsPickerCache) return;
    final cache = await _temporaryDirectory();
    if (!await cache.exists()) return;
    // Links are not followed, so nothing outside the cache folder goes. The
    // sweep is best effort: a leftover cache file must not block logout.
    try {
      await for (final entity in cache.list(
        recursive: true,
        followLinks: false,
      )) {
        final extension = p.extension(entity.path).toLowerCase();
        if (entity is File && _pickedImageExtensions.contains(extension)) {
          try {
            await entity.delete();
          } on FileSystemException {
            // Locked or already gone: skip it.
          }
        }
      }
    } on FileSystemException {
      // An unreadable folder in the cache: keep what was already deleted.
    }
  }
}
