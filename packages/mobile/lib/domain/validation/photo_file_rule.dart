import '../errors.dart';

/// Image formats a photo can be attached in (R008, S8.4): the ones the backend
/// accepts in a photo data URL.
enum PhotoFormat {
  jpeg('image/jpeg'),
  png('image/png'),
  webp('image/webp');

  const PhotoFormat(this.mimeType);

  /// The mime type of the `data:<mime>;base64,` URL the photo is sent in.
  final String mimeType;
}

/// Largest photo file accepted, in bytes: the backend's 6 MB decoded limit
/// (`MAX_PHOTO_BYTES` in `packages/backend/.../photo.rules.ts`, S8.5).
const maxPhotoBytes = 6 * 1024 * 1024;

/// How many leading bytes [detectPhotoFormat] needs to tell the formats apart.
const photoHeaderLength = 12;

/// Shown when a picked file is not JPEG, PNG or WEBP (S8.4).
const unsupportedPhotoFormatMessage =
    'Solo se pueden adjuntar fotos JPG, PNG o WEBP.';

/// Shown when a picked photo is over [maxPhotoBytes] (S8.5).
const photoTooLargeMessage = 'La foto supera los 6 MB. Elegí otra.';

const _pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const _jpegStart = [0xff, 0xd8, 0xff];
const _riff = [0x52, 0x49, 0x46, 0x46];
const _webp = [0x57, 0x45, 0x42, 0x50];

/// The format of a photo from its leading [bytes] (its file signature), or
/// null when it is none of [PhotoFormat].
///
/// The same signatures the backend checks (`image-signature.ts`): the file
/// name or extension is never trusted. A JPEG needs at least 4 bytes, as on
/// the backend.
PhotoFormat? detectPhotoFormat(List<int> bytes) {
  if (_startsWithAt(bytes, 0, _pngSignature)) return PhotoFormat.png;
  if (bytes.length >= 4 && _startsWithAt(bytes, 0, _jpegStart)) {
    return PhotoFormat.jpeg;
  }
  if (_startsWithAt(bytes, 0, _riff) && _startsWithAt(bytes, 8, _webp)) {
    return PhotoFormat.webp;
  }
  return null;
}

/// Checks a photo file before it is attached (S8.4, S8.5): its [header] (at
/// least [photoHeaderLength] leading bytes) must be JPEG, PNG or WEBP, and its
/// [length] at most [maxPhotoBytes].
///
/// Returns the format. Throws [InvalidPhotoFileException] with the message for
/// the operator; the format is checked first.
PhotoFormat checkPhotoFile({required List<int> header, required int length}) {
  final format = detectPhotoFormat(header);
  if (format == null) {
    throw const InvalidPhotoFileException(unsupportedPhotoFormatMessage);
  }
  if (length > maxPhotoBytes) {
    throw const InvalidPhotoFileException(photoTooLargeMessage);
  }
  return format;
}

bool _startsWithAt(List<int> bytes, int offset, List<int> expected) {
  if (bytes.length < offset + expected.length) return false;
  for (var i = 0; i < expected.length; i++) {
    if (bytes[offset + i] != expected[i]) return false;
  }
  return true;
}
