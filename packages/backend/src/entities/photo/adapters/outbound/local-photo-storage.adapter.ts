import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PhotoStoragePort } from '../../application/photo.ports';
import { StorePhotoInput } from '../../application/photo.types';
import { PhotoEntityType } from '../../domain/photo-entity-type';

/**
 * Directory, relative to the process working directory, that holds every
 * album folder. It is private: since H63 nothing under `uploads/` is served as
 * a static file, and photos are read only through the authenticated
 * `GET /receptions/:id/photos/:photoId/file` and
 * `GET /daily-reports/:id/photos/:photoId/file` routes.
 */
const PHOTO_UPLOADS_ROOT = 'uploads';

/**
 * Prefix of the `localPath` that photos stored before H63 carry: their public
 * URL at the time. The file name after it is a storage key like any other.
 */
const LEGACY_RECEPTION_URL_PREFIX = '/uploads/receptions/';

/**
 * Folder of each owner kind under `uploads/`. Reception keys carry no folder
 * (they predate the other kinds and stay valid as stored); every other kind
 * prefixes its key with its folder, so a daily report photo never lands in
 * the reception folder (S8.3).
 */
const FOLDER_OF_ENTITY_TYPE: Readonly<Record<PhotoEntityType, string>> = {
  RECEPCION: 'receptions',
  PARTE_DIARIO: 'daily-reports',
  ACTIVIDAD_MAQUINARIA: 'machinery-activities',
};

const RECEPTION_FOLDER = FOLDER_OF_ENTITY_TYPE.RECEPCION;

/**
 * `<uuid>.<ext>` for receptions and `<folder>/<uuid>.<ext>` for the other
 * kinds: the only keys this storage writes.
 */
const STORAGE_KEY_PATTERN =
  /^(?:(daily-reports|machinery-activities)\/)?([a-f0-9-]{36}\.(?:png|jpg|webp))$/;

/**
 * Stores image bytes on the local filesystem under `uploads/<folder>/<uuid>.<ext>`
 * and returns an opaque key. The directory is created on demand so a fresh
 * checkout needs no manual setup. Like the private cheque photo storage, a key
 * is validated before any path is built, so a reference can never escape its
 * folder.
 */
@Injectable()
export class LocalPhotoStorageAdapter implements PhotoStoragePort {
  private readonly root = join(process.cwd(), PHOTO_UPLOADS_ROOT);

  async store(input: StorePhotoInput): Promise<string> {
    const folder = FOLDER_OF_ENTITY_TYPE[input.entityType];
    const directory = join(this.root, folder);

    await mkdir(directory, { recursive: true });

    const fileName = `${randomUUID()}.${input.extension}`;

    await writeFile(join(directory, fileName), input.bytes, {
      flag: 'wx',
      mode: 0o600,
    });

    return folder === RECEPTION_FOLDER ? fileName : `${folder}/${fileName}`;
  }

  async read(reference: string): Promise<Uint8Array | null> {
    const path = this.pathFor(reference);

    if (!path) {
      return null;
    }

    try {
      return await readFile(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }

      throw error;
    }
  }

  async remove(reference: string): Promise<void> {
    const path = this.pathFor(reference);

    if (!path) {
      return;
    }

    try {
      await unlink(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  private pathFor(reference: string): string | null {
    const key = reference.startsWith(LEGACY_RECEPTION_URL_PREFIX)
      ? reference.slice(LEGACY_RECEPTION_URL_PREFIX.length)
      : reference;
    const match = STORAGE_KEY_PATTERN.exec(key);

    if (!match) {
      return null;
    }

    const [, folder = RECEPTION_FOLDER, fileName] = match;

    return join(this.root, folder, fileName);
  }
}
