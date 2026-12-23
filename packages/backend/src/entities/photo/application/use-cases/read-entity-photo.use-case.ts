import { EntityNotFoundError } from '../../domain/errors';
import { matchesImageSignature } from '../../domain/image-signature';
import {
  assertPhotoEntityType,
  assertRequiredText,
  photoMimeTypeForPath,
} from '../../domain/photo.rules';
import { PhotoRepositoryPort, PhotoStoragePort } from '../photo.ports';
import { PhotoFile } from '../photo.types';

/**
 * Reads the content of one photo of an album (H63). The caller's access to the
 * owning entity is checked by the inbound adapter before this runs; here the
 * photo must belong to that album, its stored path must be an image file this
 * module writes, and its bytes must still carry the signature of that image
 * type. Files stored before the signature check existed are served only when
 * they pass it.
 */
export class ReadEntityPhotoUseCase {
  constructor(
    private readonly repository: PhotoRepositoryPort,
    private readonly storage: PhotoStoragePort,
  ) {}

  async execute(
    entityType: string,
    entityId: string,
    photoId: string,
  ): Promise<PhotoFile> {
    const type = assertPhotoEntityType(entityType);
    const ownerId = assertRequiredText(entityId, 'entityId');
    const id = assertRequiredText(photoId, 'photoId');

    const photo = await this.repository.findInEntity(id, type, ownerId);

    if (!photo) {
      throw new EntityNotFoundError('No se encontró la foto');
    }

    const mimeType = photoMimeTypeForPath(photo.localPath);
    const bytes = mimeType ? await this.storage.read(photo.localPath) : null;

    if (!mimeType || !bytes || !matchesImageSignature(mimeType, bytes)) {
      throw new EntityNotFoundError('No se encontró el archivo de la foto');
    }

    return { mimeType, bytes };
  }
}
