import 'package:mobile/domain/repositories/photo_picker.dart';

/// In-memory [PhotoPicker]: returns the configured paths, or throws [error]
/// when it is set.
class FakePhotoPicker implements PhotoPicker {
  String? cameraResult;
  String? galleryResult;

  /// When non-null, every pick throws it.
  Object? error;

  int cameraCalls = 0;
  int galleryCalls = 0;

  @override
  Future<String?> pickFromCamera() async {
    cameraCalls++;
    if (error != null) throw error!;
    return cameraResult;
  }

  @override
  Future<String?> pickFromGallery() async {
    galleryCalls++;
    if (error != null) throw error!;
    return galleryResult;
  }
}
