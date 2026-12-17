/**
 * Image types whose content can be checked by their leading bytes. It is the
 * single signature check shared by every image upload (reception photos and
 * cheque photos): a declared mime type is never trusted on its own (H63).
 */
export const SIGNED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export type SignedImageMimeType = (typeof SIGNED_IMAGE_MIME_TYPES)[number];

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

function startsWithAt(
  bytes: Uint8Array,
  offset: number,
  expected: readonly number[],
): boolean {
  return (
    bytes.length >= offset + expected.length &&
    expected.every((value, index) => bytes[offset + index] === value)
  );
}

const JPEG_START = [0xff, 0xd8, 0xff];
const JPEG_END_MARKER = 0xd9;

export type ImageSignatureOptions = {
  /**
   * Also require a JPEG to end with its end-of-image marker (last byte 0xD9).
   * Cheque photos keep this stricter rule; field photos do not, because many
   * Android cameras append data after the marker.
   */
  requireJpegEndMarker?: boolean;
};

const SIGNATURES: Record<
  SignedImageMimeType,
  (bytes: Uint8Array, options: ImageSignatureOptions) => boolean
> = {
  'image/png': (bytes) => startsWithAt(bytes, 0, PNG_SIGNATURE),
  'image/jpeg': (bytes, options) =>
    bytes.length >= 4 &&
    startsWithAt(bytes, 0, JPEG_START) &&
    (!options.requireJpegEndMarker ||
      bytes[bytes.length - 1] === JPEG_END_MARKER),
  'image/webp': (bytes) =>
    startsWithAt(bytes, 0, RIFF) && startsWithAt(bytes, 8, WEBP),
};

export function isSignedImageMimeType(
  value: string,
): value is SignedImageMimeType {
  return (SIGNED_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}

/**
 * True when `bytes` carry the file signature of `mimeType`. It works on any
 * `Uint8Array`, so a Node `Buffer` is accepted without the domain depending on
 * Node APIs.
 */
export function matchesImageSignature(
  mimeType: SignedImageMimeType,
  bytes: Uint8Array,
  options: ImageSignatureOptions = {},
): boolean {
  return SIGNATURES[mimeType](bytes, options);
}
