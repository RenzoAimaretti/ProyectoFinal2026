import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/validation/photo_file_rule.dart';

/// R008 (S8.4, S8.5): only JPEG, PNG and WEBP files up to 6 MB, told apart by
/// their leading bytes like the backend does (`image-signature.ts`).
void main() {
  const jpeg = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1];
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d];
  const webp = [
    0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, //
  ];
  const gif = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0];

  group('detectPhotoFormat', () {
    test('reads JPEG, PNG and WEBP from their signatures', () {
      expect(detectPhotoFormat(jpeg), PhotoFormat.jpeg);
      expect(detectPhotoFormat(png), PhotoFormat.png);
      expect(detectPhotoFormat(webp), PhotoFormat.webp);
    });

    test('each format carries the mime type of its data URL', () {
      expect(PhotoFormat.jpeg.mimeType, 'image/jpeg');
      expect(PhotoFormat.png.mimeType, 'image/png');
      expect(PhotoFormat.webp.mimeType, 'image/webp');
    });

    test('anything else, or too few bytes, has no format', () {
      expect(detectPhotoFormat(gif), isNull);
      expect(detectPhotoFormat(const []), isNull);
      expect(detectPhotoFormat(const [0xff, 0xd8, 0xff]), isNull);
      // A RIFF file that is not WEBP (a WAV).
      expect(
        detectPhotoFormat(const [
          0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45, //
        ]),
        isNull,
      );
    });
  });

  group('checkPhotoFile', () {
    test('the limit is the backend 6 MB decoded limit', () {
      expect(maxPhotoBytes, 6 * 1024 * 1024);
    });

    test('accepts a supported photo up to exactly 6 MB', () {
      expect(
        checkPhotoFile(header: png, length: maxPhotoBytes),
        PhotoFormat.png,
      );
    });

    test(
      'a file that is not JPG, PNG or WEBP is rejected with its message',
      () {
        expect(
          () => checkPhotoFile(header: gif, length: 1000),
          throwsA(
            isA<InvalidPhotoFileException>().having(
              (e) => e.message,
              'message',
              'Solo se pueden adjuntar fotos JPG, PNG o WEBP.',
            ),
          ),
        );
      },
    );

    test('a photo over 6 MB is rejected with its message', () {
      expect(
        () => checkPhotoFile(header: jpeg, length: maxPhotoBytes + 1),
        throwsA(
          isA<InvalidPhotoFileException>().having(
            (e) => e.message,
            'message',
            'La foto supera los 6 MB. Elegí otra.',
          ),
        ),
      );
    });
  });
}
