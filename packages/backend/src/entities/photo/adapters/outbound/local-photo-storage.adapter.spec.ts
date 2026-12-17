import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalPhotoStorageAdapter } from './local-photo-storage.adapter';

const bytes = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const LEGACY_KEY = '0b8a4f8e-3c1d-4f7a-9a51-6f2f6f0c1a2b.png';

describe('LocalPhotoStorageAdapter (H63)', () => {
  let root: string;
  let directory: string;
  let storage: LocalPhotoStorageAdapter;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'photos-test-'));
    directory = join(root, 'receptions');
    await mkdir(directory, { recursive: true });
    storage = new LocalPhotoStorageAdapter();
    (storage as unknown as { root: string }).root = root;
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('stores the bytes under an opaque key, not a public URL, and reads them back', async () => {
    const key = await storage.store({
      entityType: 'RECEPCION',
      extension: 'png',
      bytes,
    });

    expect(key).toMatch(/^[a-f0-9-]{36}\.png$/);
    expect(key).not.toContain('/uploads');
    expect(await readdir(directory)).toEqual([key]);
    await expect(storage.read(key)).resolves.toEqual(bytes);
  });

  it('reads a file stored before H63 through its legacy public path', async () => {
    await writeFile(join(directory, LEGACY_KEY), bytes);

    await expect(
      storage.read(`/uploads/receptions/${LEGACY_KEY}`),
    ).resolves.toEqual(bytes);
  });

  it.each([
    ['a traversal', '../secret.png'],
    ['a legacy traversal', '/uploads/receptions/../../.env'],
    ['a mobile path of another album', '/photos/report-1/1.jpg'],
    [
      'a key with an unknown extension',
      '0b8a4f8e-3c1d-4f7a-9a51-6f2f6f0c1a2b.html',
    ],
  ])('reads nothing for %s', async (_label, reference) => {
    await expect(storage.read(reference)).resolves.toBeNull();
  });

  it('stores daily report photos in their own folder, never in the reception one (S8.3)', async () => {
    const key = await storage.store({
      entityType: 'PARTE_DIARIO',
      extension: 'jpg',
      bytes,
    });

    expect(key).toMatch(/^daily-reports\/[a-f0-9-]{36}\.jpg$/);
    expect(await readdir(directory)).toEqual([]);
    expect(await readdir(join(root, 'daily-reports'))).toEqual([
      key.slice('daily-reports/'.length),
    ]);
    await expect(storage.read(key)).resolves.toEqual(bytes);
    if (process.platform !== 'win32') {
      expect((await stat(join(root, key))).mode & 0o777).toBe(0o600);
    }
  });

  it('removes a stored file and ignores a reference it does not hold', async () => {
    const key = await storage.store({
      entityType: 'PARTE_DIARIO',
      extension: 'png',
      bytes,
    });

    await storage.remove(key);
    await expect(storage.read(key)).resolves.toBeNull();
    await expect(storage.remove(key)).resolves.toBeUndefined();
    await expect(storage.remove('../secret.png')).resolves.toBeUndefined();
  });

  it.each([
    ['a daily report traversal', 'daily-reports/../receptions/x.png'],
    ['an unknown folder', 'cheques/0b8a4f8e-3c1d-4f7a-9a51-6f2f6f0c1a2b.png'],
  ])('reads nothing for %s', async (_label, reference) => {
    await expect(storage.read(reference)).resolves.toBeNull();
  });

  it('reads nothing for a key whose file is missing', async () => {
    await expect(storage.read(LEGACY_KEY)).resolves.toBeNull();
  });
});
