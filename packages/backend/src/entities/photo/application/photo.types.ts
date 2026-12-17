import { PhotoEntityType } from '../domain/photo-entity-type';

/** A persisted photo: the album key plus the path of the file it references. */
export type PhotoRecord = {
  id: string;
  entityType: PhotoEntityType;
  entityId: string;
  localPath: string;
  orderIndex: number;
  createdAt: Date;
};

/**
 * The album key is not part of the input: the caller passes the entity that
 * owns the photo, exactly as the schema stores it.
 */
export type AttachPhotoInput = {
  localPath: string;
  orderIndex?: number;
};

/**
 * `id` is the client photo id (S8.2); without it the database names the photo.
 */
export type AttachPhotoData = {
  id?: string;
  entityType: PhotoEntityType;
  entityId: string;
  localPath: string;
  orderIndex: number;
};

/**
 * Input of an attach coming from an inbound adapter that carries the image
 * itself as a base64 data URL instead of an already-stored path.
 */
export type AttachPhotoFromDataUrlInput = {
  id?: string;
  dataUrl: string;
  orderIndex?: number;
};

/**
 * The decoded payload handed to the storage capability after the data URL has
 * been validated: the exact bytes whose signature was checked. The owner kind
 * lets the storage keep each kind of album apart.
 */
export type StorePhotoInput = {
  entityType: PhotoEntityType;
  extension: string;
  bytes: Uint8Array;
};

/** The content of one stored photo, ready to be served to an allowed caller. */
export type PhotoFile = {
  mimeType: string;
  bytes: Uint8Array;
};
