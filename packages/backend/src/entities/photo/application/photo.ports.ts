import { PhotoEntityType } from '../domain/photo-entity-type';
import { AttachPhotoData, PhotoRecord, StorePhotoInput } from './photo.types';

export const PHOTO_REPOSITORY = Symbol('PHOTO_REPOSITORY');
export const PHOTO_ATTACHMENT = Symbol('PHOTO_ATTACHMENT');
export const PHOTO_STORAGE = Symbol('PHOTO_STORAGE');

/**
 * Reads and removes photos. Every operation is scoped by the
 * `(entityType, entityId)` album, the only owner the Photo table stores. The
 * table has no company or tenant column, so no broader scope can be enforced at
 * this boundary.
 *
 * The port deliberately has no `create`: a raw insert could bypass the
 * five-photo limit. Attaching is only available through
 * `PhotoAttachmentPort`, which enforces the limit and the insert atomically.
 */
export interface PhotoRepositoryPort {
  /**
   * Any photo with this id, whatever album holds it. Used only to recognise a
   * replayed client photo id (S8.2) before any byte is written.
   */
  findById(id: string): Promise<PhotoRecord | null>;
  findByEntity(
    entityType: PhotoEntityType,
    entityId: string,
  ): Promise<PhotoRecord[]>;
  findInEntity(
    id: string,
    entityType: PhotoEntityType,
    entityId: string,
  ): Promise<PhotoRecord | null>;
  deleteFromEntity(
    id: string,
    entityType: PhotoEntityType,
    entityId: string,
  ): Promise<boolean>;
}

/**
 * Capability: attach one photo while enforcing the five-photo limit of its
 * album (R008, CUU06/R014).
 *
 * When the data carries a client id (S8.2) that is already stored, the stored
 * photo is returned when it belongs to the same album, before the limit is
 * checked, and `PhotoIdConflictError` is thrown when it belongs to another
 * one. A returned photo whose `localPath` differs from the one passed in is
 * therefore a replay, and the caller owns the file it stored.
 *
 * The count that decides the limit and the insert that consumes the slot must
 * be one atomic decision: a separate read followed by a write lets two
 * concurrent attachments both observe a free slot and both persist, which
 * yields a sixth photo. The adapter owns that atomicity, so this port is the
 * only way into the album.
 */
export interface PhotoAttachmentPort {
  attachWithLimit(data: AttachPhotoData): Promise<PhotoRecord>;
}

/**
 * Capability: persist the bytes of one image privately and read them back.
 * `store` returns an opaque storage reference (never a public URL, H63) that is
 * kept as the photo `localPath`; `read` resolves a reference to its bytes, or
 * `null` when the reference is not a file this storage holds; `remove` deletes
 * a stored file and ignores a reference it does not hold. Keeping the
 * filesystem behind a port lets the use cases stay free of Node file APIs.
 */
export interface PhotoStoragePort {
  store(input: StorePhotoInput): Promise<string>;
  read(reference: string): Promise<Uint8Array | null>;
  remove(reference: string): Promise<void>;
}
