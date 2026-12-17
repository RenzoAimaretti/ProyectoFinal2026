import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalPhotoStorageAdapter } from './local-photo-storage.adapter';

const bytes = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const LEGACY_KEY = '0b8a4f8e-3c1d-4f7a-9a51-6f2f6f0c1a2b.png';

describe('LocalPhotoStorageAdapter (H63)', () => {
  let directory: string;
  let storage: LocalPhotoStorageAdapter;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'reception-photos-test-'));
    storage = new LocalPhotoStorageAdapter();
    (storage as unknown as { directory: string }).directory = directory;
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('stores the bytes under an opaque key, not a public URL, and reads them back', async () => {
    const key = await storage.store({ extension: 'png', bytes });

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

  it('reads nothing for a key whose file is missing', async () => {
    await expect(storage.read(LEGACY_KEY)).resolves.toBeNull();
  });
});
