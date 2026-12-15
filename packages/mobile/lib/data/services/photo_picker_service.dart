import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../../domain/repositories/photo_picker.dart';

/// Helper delgado sobre `image_picker` para capturar fotos (cámara/galería).
///
/// Devuelve la ruta del archivo temporal (o `null` si el usuario cancela) para
/// que `AddPhotoUseCase` la copie a app-docs. Implements the [PhotoPicker]
/// port: platform errors are translated to [PhotoPickFailure] so callers never
/// see a plugin exception.
class PhotoPickerService implements PhotoPicker {
  PhotoPickerService({ImagePicker? picker}) : _picker = picker ?? ImagePicker();

  final ImagePicker _picker;

  @override
  Future<String?> pickFromCamera() => _pick(ImageSource.camera);

  @override
  Future<String?> pickFromGallery() => _pick(ImageSource.gallery);

  Future<String?> _pick(ImageSource source) async {
    try {
      final file = await _picker.pickImage(source: source);
      return file?.path;
    } on PlatformException catch (e) {
      // image_picker reports a refused permission as `camera_access_denied`
      // or `photo_access_denied`.
      throw PhotoPickFailure(
        permissionDenied: e.code.endsWith('access_denied'),
        cause: e,
      );
    }
  }
}
