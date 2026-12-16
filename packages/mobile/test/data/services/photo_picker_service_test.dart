import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mobile/data/services/photo_picker_service.dart';
import 'package:mobile/domain/repositories/photo_picker.dart';

/// Records the options of every `pickImage` call; throws [error] when set.
class _RecordingImagePicker extends ImagePicker {
  final calls =
      <
        ({
          ImageSource source,
          double? maxWidth,
          double? maxHeight,
          int? imageQuality,
        })
      >[];
  PlatformException? error;

  @override
  Future<XFile?> pickImage({
    required ImageSource source,
    double? maxWidth,
    double? maxHeight,
    int? imageQuality,
    CameraDevice preferredCameraDevice = CameraDevice.rear,
    bool requestFullMetadata = true,
  }) async {
    calls.add((
      source: source,
      maxWidth: maxWidth,
      maxHeight: maxHeight,
      imageQuality: imageQuality,
    ));
    if (error != null) throw error!;
    return XFile('/cache/picked.jpg');
  }
}

void main() {
  late _RecordingImagePicker picker;
  late PhotoPickerService sut;

  setUp(() {
    picker = _RecordingImagePicker();
    sut = PhotoPickerService(picker: picker);
  });

  test(
    'H41: camera photos are resized to 1920 px and compressed to 80',
    () async {
      final path = await sut.pickFromCamera();

      expect(path, '/cache/picked.jpg');
      expect(picker.calls.single, (
        source: ImageSource.camera,
        maxWidth: 1920.0,
        maxHeight: 1920.0,
        imageQuality: 80,
      ));
    },
  );

  test(
    'H41: gallery photos are resized to 1920 px and compressed to 80',
    () async {
      await sut.pickFromGallery();

      expect(picker.calls.single, (
        source: ImageSource.gallery,
        maxWidth: 1920.0,
        maxHeight: 1920.0,
        imageQuality: 80,
      ));
    },
  );

  test('a refused permission still becomes a PhotoPickFailure', () async {
    picker.error = PlatformException(code: 'camera_access_denied');

    await expectLater(
      sut.pickFromCamera(),
      throwsA(
        isA<PhotoPickFailure>().having(
          (f) => f.permissionDenied,
          'permissionDenied',
          isTrue,
        ),
      ),
    );
  });
}
