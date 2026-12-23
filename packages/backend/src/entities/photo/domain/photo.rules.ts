import { InvalidInputError, PhotoLimitExceededError } from './errors';
import { SignedImageMimeType, matchesImageSignature } from './image-signature';
import { PHOTO_ENTITY_TYPES, PhotoEntityType } from './photo-entity-type';

/**
 * R008 (daily report) and CUU06/R014 (reception of inputs): an entity holds at
 * most five backing photos. The album key is `(entityType, entityId)`, the only
 * scope the Photo table carries.
 */
export const MAX_PHOTOS_PER_ENTITY = 5;

export function isPhotoEntityType(value: unknown): value is PhotoEntityType {
  return (
    typeof value === 'string' &&
    (PHOTO_ENTITY_TYPES as readonly string[]).includes(value)
  );
}

export function assertPhotoEntityType(value: unknown): PhotoEntityType {
  if (!isPhotoEntityType(value)) {
    throw new InvalidInputError(
      `El campo entityType debe ser uno de estos valores: ${PHOTO_ENTITY_TYPES.join(', ')}`,
    );
  }

  return value;
}

export function assertRequiredText(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new InvalidInputError(`El campo ${fieldName} es obligatorio`);
  }

  return value.trim();
}

const PHOTO_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * S8.2: the phone may send the id of the photo so a retried upload is
 * recognised. It is optional; when present it must be a UUID, the format the
 * server generates for photos it names itself.
 */
export function assertOptionalPhotoId(value: unknown): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || !PHOTO_ID_PATTERN.test(value)) {
    throw new InvalidInputError('El campo id debe ser un UUID válido');
  }

  return value;
}

/**
 * `orderIndex` is the position of the photo inside its album. It matches the
 * schema default of 0 when the caller does not send one.
 */
export function assertOrderIndex(value: unknown): number {
  if (value === undefined) {
    return 0;
  }

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new InvalidInputError('El campo orderIndex debe ser un entero mayor o igual que 0');
  }

  return value;
}

export function assertPhotoLimit(
  entityType: PhotoEntityType,
  entityId: string,
  currentCount: number,
): void {
  if (currentCount >= MAX_PHOTOS_PER_ENTITY) {
    throw new PhotoLimitExceededError(
      entityType,
      entityId,
      MAX_PHOTOS_PER_ENTITY,
    );
  }
}

/**
 * Accepted image mime types for a base64 data URL and the file extension each
 * one maps to when stored on disk.
 */
export const ALLOWED_PHOTO_MIME_TYPES: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

/**
 * The signature each accepted mime type is checked against; `image/jpg` is an
 * alias of `image/jpeg`.
 */
const SIGNATURE_OF_PHOTO_MIME_TYPE: Readonly<
  Record<string, SignedImageMimeType>
> = {
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/webp': 'image/webp',
};

/** Content type each stored file extension is served with. */
const MIME_TYPE_OF_PHOTO_EXTENSION: Readonly<
  Record<string, SignedImageMimeType>
> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

/** Maximum size of the decoded image, in bytes (6 MB). */
export const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

const BASE64_DATA_URL_PATTERN =
  /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

export type ParsedPhotoDataUrl = {
  mimeType: string;
  extension: string;
  bytes: Uint8Array;
  byteLength: number;
};

/**
 * Number of bytes a base64 payload decodes to, derived from its length and
 * padding so the domain never needs a Node `Buffer`.
 */
function base64ByteLength(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;

  return (base64.length / 4) * 3 - padding;
}

/**
 * Decodes an already validated base64 payload with the standard `atob`, so the
 * domain stays free of Node `Buffer`.
 */
function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

/**
 * Parses and validates the base64 image data URL a client sends when attaching
 * a photo. It accepts only png, jpeg, jpg and webp, rejects anything that is not
 * a well-formed base64 data URL, refuses payloads above `MAX_PHOTO_BYTES` once
 * decoded, and refuses bytes that do not carry the file signature of the
 * declared type (H63), with the same check cheque photos use. Every rejection is an `InvalidInputError` so the inbound adapter
 * can answer 400.
 */
export function parsePhotoDataUrl(value: unknown): ParsedPhotoDataUrl {
  if (typeof value !== 'string' || value.length === 0) {
    throw new InvalidInputError('El campo dataUrl es obligatorio');
  }

  const match = BASE64_DATA_URL_PATTERN.exec(value);

  if (!match) {
    throw new InvalidInputError(
      'La foto debe ser una imagen png, jpeg, jpg o webp en base64',
    );
  }

  const [, mimeType, base64] = match;

  if (base64.length % 4 !== 0) {
    throw new InvalidInputError('La foto no contiene una imagen en base64 válida');
  }

  const byteLength = base64ByteLength(base64);

  if (byteLength === 0) {
    throw new InvalidInputError('La foto está vacía');
  }

  if (byteLength > MAX_PHOTO_BYTES) {
    throw new InvalidInputError(
      `La foto no puede superar los ${MAX_PHOTO_BYTES} bytes`,
    );
  }

  const bytes = decodeBase64(base64);

  if (!matchesImageSignature(SIGNATURE_OF_PHOTO_MIME_TYPE[mimeType], bytes)) {
    throw new InvalidInputError(
      'El contenido de la foto no coincide con su tipo de imagen',
    );
  }

  return {
    mimeType,
    extension: ALLOWED_PHOTO_MIME_TYPES[mimeType],
    bytes,
    byteLength,
  };
}

/**
 * Content type of a stored photo, taken from the extension of its stored path,
 * or `null` when the path is not one of the image files this module writes.
 */
export function photoMimeTypeForPath(
  localPath: string,
): SignedImageMimeType | null {
  const extension = /\.([a-z]+)$/.exec(localPath)?.[1];

  return extension !== undefined &&
    Object.hasOwn(MIME_TYPE_OF_PHOTO_EXTENSION, extension)
    ? MIME_TYPE_OF_PHOTO_EXTENSION[extension]
    : null;
}
