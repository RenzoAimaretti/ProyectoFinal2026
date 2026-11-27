import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ChequePhotoStoragePort } from '../../application/cheque.ports';

@Injectable()
export class PrivateChequePhotoStorage implements ChequePhotoStoragePort {
  private readonly directory = join(
    process.cwd(),
    '.private-instrument-photos',
  );

  private pathFor(key: string): string {
    if (!/^[a-f0-9-]{36}$/.test(key))
      throw new Error('Invalid photo storage key');
    return join(this.directory, key);
  }

  async write(bytes: Buffer): Promise<string> {
    const key = randomUUID();
    await mkdir(this.directory, { recursive: true });
    await writeFile(this.pathFor(key), bytes, { flag: 'wx', mode: 0o600 });
    return key;
  }

  read(key: string): Promise<Buffer> {
    return readFile(this.pathFor(key));
  }
  remove(key: string): Promise<void> {
    return unlink(this.pathFor(key));
  }
}
