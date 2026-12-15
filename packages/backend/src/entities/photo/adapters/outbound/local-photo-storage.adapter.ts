import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PhotoStoragePort } from '../../application/photo.ports';
import { StorePhotoInput } from '../../application/photo.types';

/**
 * Directory, relative to the process working directory, where reception photos
 * are written. It is private: since H63 nothing under `uploads/` is served as a
 * static file, and the photos are read only through the authenticated
 * `GET /receptions/:id/photos/:photoId/file` route.
 */
export const RECEPTION_UPLOADS_DIR = 'uploads/receptions';

/**
 * Prefix of the `localPath` that photos stored before H63 carry: their public
 * URL at the time. The file name after it is a storage key like any other.
 */
const LEGACY_RECEPTION_URL_PREFIX = '/uploads/receptions/';

/** `<uuid>.<ext>`: the only file names this storage writes. */
const STORAGE_KEY_PATTERN = /^[a-f0-9-]{36}\.(?:png|jpg|webp)$/;

/**
 * Stores image bytes on the local filesystem under
 * `uploads/receptions/<uuid>.<ext>` and returns the opaque key `<uuid>.<ext>`.
 * The directory is created on demand so a fresh checkout needs no manual
 * setup. Like the private cheque photo storage, a key is validated before any
 * path is built, so a reference can never escape the directory.
 */
@Injectable()
export class LocalPhotoStorageAdapter implements PhotoStoragePort {
  private readonly directory = join(process.cwd(), RECEPTION_UPLOADS_DIR);

  async store(input: StorePhotoInput): Promise<string> {
    await mkdir(this.directory, { recursive: true });

    const key = `${randomUUID()}.${input.extension}`;

    await writeFile(join(this.directory, key), input.bytes, {
      flag: 'wx',
      mode: 0o600,
    });

    return key;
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

  private pathFor(reference: string): string | null {
    const key = reference.startsWith(LEGACY_RECEPTION_URL_PREFIX)
      ? reference.slice(LEGACY_RECEPTION_URL_PREFIX.length)
      : reference;

    return STORAGE_KEY_PATTERN.test(key) ? join(this.directory, key) : null;
  }
}
