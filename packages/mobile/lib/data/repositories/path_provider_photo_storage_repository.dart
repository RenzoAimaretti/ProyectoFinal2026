import 'dart:io';

import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:uuid/uuid.dart';

import '../../domain/repositories/photo_storage_repository.dart';

/// Almacenamiento físico de fotos en `<app-docs>/photos/` usando
/// `path_provider` + `path`. Implementa [PhotoStorageRepository] (design §6.2)
/// y [PhotoFilesCleaner] (logout, H41).
class PathProviderPhotoStorageRepository
    implements PhotoStorageRepository, PhotoFilesCleaner {
  /// [documentsDirectory] defaults to the app documents directory; tests pass
  /// a temporary one.
  PathProviderPhotoStorageRepository({
    Future<Directory> Function()? documentsDirectory,
  }) : _documentsDirectory =
           documentsDirectory ?? getApplicationDocumentsDirectory;

  final Future<Directory> Function() _documentsDirectory;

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

  /// Deletes the whole `<app-docs>/photos/` folder; [copyToAppDocs] creates
  /// it again for the next photo.
  @override
  Future<void> deleteAll() async {
    final photos = await _photosDirectory();
    if (await photos.exists()) {
      await photos.delete(recursive: true);
    }
  }
}
