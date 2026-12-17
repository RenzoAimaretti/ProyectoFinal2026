import 'dart:io';

import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import '../../domain/repositories/picked_photo_files.dart';

/// [PickedPhotoFiles] over `dart:io` (S8.4, S8.5).
///
/// On Android and iOS image_picker writes each pick to the app cache folder,
/// so a rejected pick is deleted from there. On desktop the picker returns the
/// user's own file, which is never deleted (H74). A path outside the cache
/// folder is never deleted either.
class IoPickedPhotoFiles implements PickedPhotoFiles {
  /// [temporaryDirectory] defaults to the app cache folder; [deletesPickedFiles]
  /// defaults to true only on Android and iOS. Tests pass both.
  IoPickedPhotoFiles({
    Future<Directory> Function()? temporaryDirectory,
    bool? deletesPickedFiles,
  }) : _temporaryDirectory = temporaryDirectory ?? getTemporaryDirectory,
       _deletesPickedFiles =
           deletesPickedFiles ?? (Platform.isAndroid || Platform.isIOS);

  final Future<Directory> Function() _temporaryDirectory;
  final bool _deletesPickedFiles;

  @override
  Future<PickedPhotoFile> inspect(
    String path, {
    required int headerLength,
  }) async {
    final file = File(path);
    final length = await file.length();
    final header = <int>[];
    await for (final chunk in file.openRead(0, headerLength)) {
      header.addAll(chunk);
    }
    return PickedPhotoFile(header: header, length: length);
  }

  @override
  Future<void> discard(String path) async {
    if (!_deletesPickedFiles) return;
    final cache = await _temporaryDirectory();
    if (!p.isWithin(cache.path, path)) return;
    final file = File(path);
    if (await file.exists()) await file.delete();
  }
}
