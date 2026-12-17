import 'dart:async';

/// Captures a photo with the device camera or picks one from the gallery.
///
/// The domain does not know `image_picker`; this port lets ViewModels and the
/// photo grid ask for a photo without depending on the concrete plugin
/// adapter, which `main.dart` wires.
abstract class PhotoPicker {
  /// Returns the path of the temporary file, or `null` when the user cancels.
  ///
  /// Throws [PhotoPickFailure] when the platform cannot deliver a photo.
  Future<String?> pickFromCamera();

  /// Returns the path of the temporary file, or `null` when the user cancels.
  ///
  /// Throws [PhotoPickFailure] when the platform cannot deliver a photo.
  Future<String?> pickFromGallery();
}

/// The platform could not deliver a photo (for example, permission denied).
class PhotoPickFailure implements Exception {
  const PhotoPickFailure({required this.permissionDenied, this.cause});

  /// The user or the system refused access to the camera or the gallery.
  final bool permissionDenied;

  /// The underlying platform error, kept for diagnostics.
  final Object? cause;

  @override
  String toString() =>
      'PhotoPickFailure(permissionDenied: $permissionDenied, cause: $cause)';
}
