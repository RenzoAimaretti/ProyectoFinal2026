import { InvalidInputError, PhotoLimitExceededError } from './errors';
import {
  MAX_PHOTO_BYTES,
  MAX_PHOTOS_PER_ENTITY,
  assertOrderIndex,
  assertPhotoEntityType,
  assertPhotoLimit,
  assertRequiredText,
  isPhotoEntityType,
  parsePhotoDataUrl,
} from './photo.rules';

describe('Photo domain rules', () => {
  describe('assertPhotoEntityType', () => {
    it.each(['PARTE_DIARIO', 'RECEPCION', 'ACTIVIDAD_MAQUINARIA'])(
      'accepts the schema entity type %s',
      (value) => {
        expect(assertPhotoEntityType(value)).toBe(value);
      },
    );

    it.each([
      ['an unknown entity type', 'LOTE'],
      ['the mobile-only name of a known entity', 'DAILY_REPORT'],
      ['a numeric value', 7],
      ['a missing value', undefined],
    ])('rejects %s', (_label, value) => {
      expect(() => assertPhotoEntityType(value)).toThrow(InvalidInputError);
    });
  });

  describe('isPhotoEntityType', () => {
    it('reports a supported entity type as photo owner', () => {
      expect(isPhotoEntityType('RECEPCION')).toBe(true);
    });

    it('reports an unsupported value as not a photo owner', () => {
      expect(isPhotoEntityType('RECEPTION')).toBe(false);
    });
  });

  describe('assertRequiredText', () => {
    it('returns the trimmed text', () => {
      expect(assertRequiredText('  /docs/photo-1.jpg  ', 'localPath')).toBe(
        '/docs/photo-1.jpg',
      );
    });

    it.each([
      ['an empty string', ''],
      ['a blank string', '   '],
      ['null', null],
      ['a missing value', undefined],
      ['a number', 12],
    ])('rejects %s', (_label, value) => {
      expect(() => assertRequiredText(value, 'localPath')).toThrow(
        InvalidInputError,
      );
    });

    it('names the offending field', () => {
      expect(() => assertRequiredText('', 'entityId')).toThrow('entityId');
    });
  });

  describe('assertOrderIndex', () => {
    it('defaults a missing order index to the schema default', () => {
      expect(assertOrderIndex(undefined)).toBe(0);
    });

    it('keeps an explicit order index', () => {
      expect(assertOrderIndex(3)).toBe(3);
    });

    it.each([
      ['a negative index', -1],
      ['a fractional index', 1.5],
      ['NaN', Number.NaN],
      ['Infinity', Number.POSITIVE_INFINITY],
      ['a numeric string', '2'],
      ['null', null],
    ])('rejects %s', (_label, value) => {
      expect(() => assertOrderIndex(value)).toThrow(InvalidInputError);
    });
  });

  describe('assertPhotoLimit', () => {
    it('uses a limit of five photos per entity', () => {
      expect(MAX_PHOTOS_PER_ENTITY).toBe(5);
    });

    it('accepts an album still below the limit', () => {
      expect(() =>
        assertPhotoLimit('PARTE_DIARIO', 'report-1', MAX_PHOTOS_PER_ENTITY - 1),
      ).not.toThrow();
    });

    it('rejects a further photo once the album is full', () => {
      expect(() =>
        assertPhotoLimit('PARTE_DIARIO', 'report-1', MAX_PHOTOS_PER_ENTITY),
      ).toThrow(PhotoLimitExceededError);
    });

    it('names the full album in the error', () => {
      expect(() => assertPhotoLimit('RECEPCION', 'reception-9', 5)).toThrow(
        'RECEPCION reception-9',
      );
    });
  });

  describe('parsePhotoDataUrl', () => {
    const PNG_BYTES = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const JPEG_BYTES = Buffer.from('ffd8ffe000104a464946ffd9', 'hex');
    const WEBP_BYTES = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from('04000000', 'hex'),
      Buffer.from('WEBPVP8 '),
    ]);
    const dataUrl = (mimeType: string, bytes: Buffer) =>
      `data:${mimeType};base64,${bytes.toString('base64')}`;
    const pngOfSize = (size: number) => {
      const bytes = Buffer.alloc(size);
      PNG_BYTES.copy(bytes);
      return bytes;
    };

    it.each([
      ['image/png', 'png', PNG_BYTES],
      ['image/jpeg', 'jpg', JPEG_BYTES],
      ['image/jpg', 'jpg', JPEG_BYTES],
      ['image/webp', 'webp', WEBP_BYTES],
    ])('accepts a real %s and maps it to .%s', (mimeType, extension, bytes) => {
      const parsed = parsePhotoDataUrl(dataUrl(mimeType, bytes));

      expect(parsed.mimeType).toBe(mimeType);
      expect(parsed.extension).toBe(extension);
      expect(Buffer.from(parsed.bytes)).toEqual(bytes);
      expect(parsed.byteLength).toBe(bytes.length);
    });

    it.each([
      [
        'a text body labelled image/png',
        'image/png',
        Buffer.from('<html>hi</html>'),
      ],
      ['a JPEG labelled image/png', 'image/png', JPEG_BYTES],
      ['a PNG labelled image/jpeg', 'image/jpeg', PNG_BYTES],
      ['a PNG labelled image/jpg', 'image/jpg', PNG_BYTES],
      ['a PNG labelled image/webp', 'image/webp', PNG_BYTES],
    ])(
      'rejects %s because its bytes do not match the type (H63)',
      (_label, mimeType, bytes) => {
        expect(() => parsePhotoDataUrl(dataUrl(mimeType, bytes))).toThrow(
          new InvalidInputError(
            'El contenido de la foto no coincide con su tipo de imagen',
          ),
        );
      },
    );

    it('accepts a camera JPEG with bytes after its end marker', () => {
      const trailing = Buffer.concat([JPEG_BYTES, Buffer.from('0011', 'hex')]);

      expect(parsePhotoDataUrl(dataUrl('image/jpeg', trailing)).bytes).toEqual(
        Uint8Array.from(trailing),
      );
    });

    it('accepts a decoded payload exactly at the 6 MB limit', () => {
      expect(() =>
        parsePhotoDataUrl(dataUrl('image/png', pngOfSize(MAX_PHOTO_BYTES))),
      ).not.toThrow();
    });

    it('rejects a decoded payload above the 6 MB limit', () => {
      expect(() =>
        parsePhotoDataUrl(dataUrl('image/png', pngOfSize(MAX_PHOTO_BYTES + 1))),
      ).toThrow(InvalidInputError);
    });

    it.each([
      ['a missing value', undefined],
      ['an empty string', ''],
      ['a non-image data URL', 'data:text/plain;base64,AA=='],
      ['an unsupported image type', 'data:image/gif;base64,AA=='],
      ['a data URL without the base64 marker', 'data:image/png,AA=='],
      ['a raw URL', 'https://cdn.example.com/photo.png'],
      ['base64 with invalid characters', 'data:image/png;base64,AAAA$'],
      [
        'base64 whose length is not a multiple of four',
        'data:image/png;base64,AAA',
      ],
    ])('rejects %s', (_label, value) => {
      expect(() => parsePhotoDataUrl(value)).toThrow(InvalidInputError);
    });
  });
});
