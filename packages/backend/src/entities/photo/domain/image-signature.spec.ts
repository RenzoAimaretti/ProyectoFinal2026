import {
  isSignedImageMimeType,
  matchesImageSignature,
} from './image-signature';

const png = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
const webp = Uint8Array.from([
  ...Buffer.from('RIFF'),
  0x04,
  0x00,
  0x00,
  0x00,
  ...Buffer.from('WEBPVP8 '),
]);
const text = Uint8Array.from(Buffer.from('<html>not an image</html>'));

describe('image signature (H63)', () => {
  it.each([
    ['image/png', png],
    ['image/jpeg', jpeg],
    ['image/webp', webp],
  ] as const)('accepts the real signature of %s', (mimeType, bytes) => {
    expect(matchesImageSignature(mimeType, bytes)).toBe(true);
  });

  it.each([
    ['image/png', text],
    ['image/png', jpeg],
    ['image/jpeg', png],
    ['image/jpeg', jpeg.subarray(0, 3)],
    ['image/webp', png],
    ['image/png', png.subarray(0, 7)],
    ['image/webp', webp.subarray(0, 11)],
  ] as const)('rejects bytes that are not a %s', (mimeType, bytes) => {
    expect(matchesImageSignature(mimeType, bytes)).toBe(false);
  });

  it('accepts a camera JPEG with bytes after its end marker by default', () => {
    const trailing = Uint8Array.from([...jpeg, 0x00, 0x11, 0x22]);

    expect(matchesImageSignature('image/jpeg', trailing)).toBe(true);
    expect(
      matchesImageSignature('image/jpeg', trailing, {
        requireJpegEndMarker: true,
      }),
    ).toBe(false);
    expect(
      matchesImageSignature('image/jpeg', jpeg, { requireJpegEndMarker: true }),
    ).toBe(true);
  });

  it('accepts a Node Buffer, which is a Uint8Array', () => {
    expect(matchesImageSignature('image/png', Buffer.from(png))).toBe(true);
  });

  it('knows only PNG, JPEG and WebP', () => {
    expect(isSignedImageMimeType('image/png')).toBe(true);
    expect(isSignedImageMimeType('image/jpeg')).toBe(true);
    expect(isSignedImageMimeType('image/webp')).toBe(true);
    expect(isSignedImageMimeType('image/jpg')).toBe(false);
    expect(isSignedImageMimeType('image/gif')).toBe(false);
    expect(isSignedImageMimeType('application/pdf')).toBe(false);
  });
});
