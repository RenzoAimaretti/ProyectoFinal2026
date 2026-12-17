import 'dart:async';

import '../errors.dart';
import '../repositories/photo_picker.dart';
import '../repositories/picked_photo_files.dart';
import '../validation/photo_file_rule.dart';

/// Picks a photo and checks it before the form adds it (R008, S8.4, S8.5).
///
/// A [PhotoPicker] itself, so the forms and the photo grid keep asking the
/// same port: a file that is not JPEG, PNG or WEBP, or is over 6 MB, throws
/// [InvalidPhotoFileException] with the message for the operator, and its
/// temporary file is dropped so it does not stay in app storage. A cancelled
/// pick returns null; picker failures pass through unchanged.
class PickPhotoUseCase implements PhotoPicker {
  PickPhotoUseCase(this._picker, this._files);

  final PhotoPicker _picker;
  final PickedPhotoFiles _files;

  @override
  Future<String?> pickFromCamera() async =>
      _checked(await _picker.pickFromCamera());

  @override
  Future<String?> pickFromGallery() async =>
      _checked(await _picker.pickFromGallery());

  Future<String?> _checked(String? path) async {
    if (path == null) return null;
    final file = await _files.inspect(path, headerLength: photoHeaderLength);
    try {
      checkPhotoFile(header: file.header, length: file.length);
    } on InvalidPhotoFileException {
      try {
        await _files.discard(path);
      } catch (_) {
        // Best effort: the operator needs the rejection, not a cleanup error.
      }
      rethrow;
    }
    return path;
  }
}
