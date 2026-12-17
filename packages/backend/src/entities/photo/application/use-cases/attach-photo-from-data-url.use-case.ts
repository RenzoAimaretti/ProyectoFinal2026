import { PhotoIdConflictError } from '../../domain/errors';
import { PhotoEntityType } from '../../domain/photo-entity-type';
import {
  assertOptionalPhotoId,
  assertOrderIndex,
  assertPhotoEntityType,
  assertRequiredText,
  parsePhotoDataUrl,
} from '../../domain/photo.rules';
import {
  PhotoAttachmentPort,
  PhotoRepositoryPort,
  PhotoStoragePort,
} from '../photo.ports';
import { AttachPhotoFromDataUrlInput, PhotoRecord } from '../photo.types';

/**
 * Attaches a photo whose bytes arrive as a base64 data URL. The data URL is
 * validated (mime, file signature and 6 MB limit) before anything is written, then the decoded
 * payload is stored through `PhotoStoragePort`, and only then the album slot is
 * claimed through `PhotoAttachmentPort`, which enforces the five-photo limit
 * atomically with the insert.
 *
 * S8.2: the client may name the photo with its own UUID. A photo already
 * stored under that id is returned as is when it belongs to the same entity,
 * before anything is written and before the limit is checked, so a retried
 * upload neither duplicates the photo nor uses another slot; an id stored for
 * another entity is a conflict.
 *
 * When the slot is not claimed (the limit rejects, the insert fails, or a
 * concurrent upload of the same id won), the file this call stored is removed,
 * best effort, so no orphan is left behind. Removing it cannot race a reader:
 * its key is new and no committed row points at it.
 */
export class AttachPhotoFromDataUrlUseCase {
  constructor(
    private readonly storage: PhotoStoragePort,
    private readonly attachment: PhotoAttachmentPort,
    private readonly repository: PhotoRepositoryPort,
  ) {}

  async execute(
    entityType: string,
    entityId: string,
    input: AttachPhotoFromDataUrlInput,
  ): Promise<PhotoRecord> {
    const type = assertPhotoEntityType(entityType);
    const ownerId = assertRequiredText(entityId, 'entityId');
    const orderIndex = assertOrderIndex(input.orderIndex);
    const id = assertOptionalPhotoId(input.id);

    if (id) {
      const stored = await this.repository.findById(id);

      if (stored) {
        return this.replayed(stored, type, ownerId);
      }
    }

    const parsed = parsePhotoDataUrl(input.dataUrl);

    const localPath = await this.storage.store({
      entityType: type,
      extension: parsed.extension,
      bytes: parsed.bytes,
    });

    let photo: PhotoRecord;

    try {
      photo = await this.attachment.attachWithLimit({
        ...(id ? { id } : {}),
        entityType: type,
        entityId: ownerId,
        localPath,
        orderIndex,
      });
    } catch (error) {
      await this.discard(localPath);
      throw error;
    }

    if (photo.localPath !== localPath) {
      await this.discard(localPath);
    }

    return photo;
  }

  private replayed(
    stored: PhotoRecord,
    entityType: PhotoEntityType,
    entityId: string,
  ): PhotoRecord {
    if (stored.entityType !== entityType || stored.entityId !== entityId) {
      throw new PhotoIdConflictError(stored.id);
    }

    return stored;
  }

  /**
   * Best effort: a failed removal must not hide the outcome of the upload, so
   * its error is dropped.
   */
  private async discard(localPath: string): Promise<void> {
    try {
      await this.storage.remove(localPath);
    } catch {
      // The upload outcome wins; an orphan file is harmless and private.
    }
  }
}
