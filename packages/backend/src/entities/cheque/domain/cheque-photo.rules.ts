import {
  isSignedImageMimeType,
  matchesImageSignature,
} from '../../photo/domain/image-signature';
import { InvalidInputError } from './errors';

const MAX_BYTES = 6 * 1024 * 1024;

export function parseChequePhoto(value: unknown): {
  mimeType: string;
  bytes: Buffer;
} {
  if (
    typeof value !== 'string' ||
    value.length > Math.ceil(MAX_BYTES / 3) * 4 + 100
  )
    throw new InvalidInputError('photo must be an image up to 6 MB');
  const match = /^data:([a-z]+\/[a-z+]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
    value,
  );
  if (!match || !isSignedImageMimeType(match[1]))
    throw new InvalidInputError('photo must be a PNG, JPEG or WebP data URL');
  const bytes = Buffer.from(match[2], 'base64');
  if (
    !bytes.length ||
    bytes.length > MAX_BYTES ||
    bytes.toString('base64') !== match[2] ||
    !matchesImageSignature(match[1], bytes, { requireJpegEndMarker: true })
  )
    throw new InvalidInputError(
      'photo content does not match its type or exceeds 6 MB',
    );
  return { mimeType: match[1], bytes };
}

export function parseChequePhotoSlot(value: unknown): 'front' | 'back' {
  if (value !== 'front' && value !== 'back')
    throw new InvalidInputError('slot must be front or back');
  return value;
}
