import 'dart:async';

/// The leading bytes and the size of a picked photo file.
class PickedPhotoFile {
  const PickedPhotoFile({required this.header, required this.length});

  /// The first bytes of the file (fewer when the file is shorter).
  final List<int> header;

  /// The size of the file, in bytes.
  final int length;
}

/// Reads and drops the files the photo picker returns, before they are copied
/// to app storage (S8.4, S8.5).
///
/// The domain does not know `dart:io` paths or the cache folder; this port
/// lets [PickPhotoUseCase] check a picked file without a platform plugin.
abstract class PickedPhotoFiles {
  /// The first [headerLength] bytes and the size of the file at [path].
  Future<PickedPhotoFile> inspect(String path, {required int headerLength});

  /// Deletes a picked file the app will not keep, when it is a temporary copy
  /// the app owns; a file the user owns (a desktop gallery pick) stays.
  Future<void> discard(String path);
}
