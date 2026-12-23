import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalPhotoStorageAdapter } from './adapters/outbound/local-photo-storage.adapter';
import { MAX_PHOTO_BYTES, parsePhotoDataUrl } from './domain/photo.rules';
import { parseChequePhoto } from '../cheque/domain/cheque-photo.rules';
import { InvalidInputError as ChequeInvalidInputError } from '../cheque/domain/errors';

// Cheque parser as it was before H63 (e78ac46), kept to pin that the shared signature check changed nothing.
const B_MAX_BYTES = 6 * 1024 * 1024;
const B_SIGNATURES: Record<string, (bytes: Buffer) => boolean> = {
  'image/png': (bytes) => bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
  'image/jpeg': (bytes) =>
    bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && bytes.at(-1) === 0xd9,
  'image/webp': (bytes) => bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP',
};
function baselineParseChequePhoto(value: unknown): { mimeType: string; bytes: Buffer } {
  if (typeof value !== 'string' || value.length > Math.ceil(B_MAX_BYTES / 3) * 4 + 100)
    throw new ChequeInvalidInputError('photo must be an image up to 6 MB');
  const match = /^data:([a-z]+\/[a-z+]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || !Object.hasOwn(B_SIGNATURES, match[1]))
    throw new ChequeInvalidInputError('photo must be a PNG, JPEG or WebP data URL');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > B_MAX_BYTES || bytes.toString('base64') !== match[2] || !B_SIGNATURES[match[1]](bytes))
    throw new ChequeInvalidInputError('photo content does not match its type or exceeds 6 MB');
  return { mimeType: match[1], bytes };
}
const outcome = (fn: () => { mimeType: string; bytes: Buffer }) => {
  try {
    const r = fn();
    return { ok: true, mime: r.mimeType, hex: Buffer.from(r.bytes).toString('hex') };
  } catch (e) {
    return { ok: false, type: (e as Error).constructor.name, msg: (e as Error).message };
  }
};
const url = (mime: string, bytes: Buffer) => `data:${mime};base64,${bytes.toString('base64')}`;
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const JPEG_HEAD = Buffer.from('ffd8ffe0', 'hex');
const pad = (head: Buffer, size: number, tail?: number) => {
  const b = Buffer.alloc(size, 0x41);
  head.copy(b, 0);
  if (tail !== undefined) b[size - 1] = tail;
  return b;
};

describe('cheque photo parser keeps its pre-H63 behaviour', () => {
  const corpus: unknown[] = [
    undefined, 1, '', 'data:image/png;base64,', 'data:image/png;base64,====',
    url('image/png', PNG), url('image/png', PNG.subarray(0, 7)), url('image/png', Buffer.concat([PNG, Buffer.from('<html>')])),
    url('image/jpeg', Buffer.from('ffd8ffd9', 'hex')), url('image/jpeg', Buffer.from('ffd8ff', 'hex')),
    url('image/jpeg', Buffer.from('ffd8ffe000', 'hex')), url('image/jpg', Buffer.from('ffd8ffd9', 'hex')),
    url('image/webp', Buffer.from('RIFF0000WEBP')), url('image/webp', Buffer.from('RIFF0000WEB')),
    url('image/webp', Buffer.from('RIFF\u00e90WEBP', 'latin1')), url('image/gif', Buffer.from('GIF89a')),
    url('image/PNG', PNG), url('text/html', PNG), 'data:image/png;base64,iVBORw0KGgo=', 'data:image/png;base64,iVBORw0KGgp=',
    url('image/png', pad(PNG, B_MAX_BYTES)), url('image/png', pad(PNG, B_MAX_BYTES + 1)),
    url('image/jpeg', pad(JPEG_HEAD, B_MAX_BYTES, 0xd9)),
  ];
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 256);
  const heads = [PNG, JPEG_HEAD, Buffer.from('RIFF'), Buffer.from(''), Buffer.from('ffd8', 'hex')];
  for (let i = 0; i < 3000; i++) {
    let bytes = Buffer.concat([heads[i % heads.length], Buffer.from(Array.from({ length: rnd() % 24 }, rnd))]);
    if (i % 7 === 0) bytes = Buffer.concat([bytes, Buffer.from([0xd9])]);
    if (i % 11 === 0 && bytes.length >= 12) bytes.write('WEBP', 8, 'latin1');
    corpus.push(url(['image/png', 'image/jpeg', 'image/webp', 'image/jpg'][i % 4], bytes));
  }
  it('gives the same outcome and message as before for every input', () => {
    const diffs = corpus
      .map((v) => ({ v: typeof v === 'string' ? v.slice(0, 80) : v, a: outcome(() => baselineParseChequePhoto(v)), b: outcome(() => parseChequePhoto(v)) }))
      .filter((r) => JSON.stringify(r.a) !== JSON.stringify(r.b));
    expect(diffs).toEqual([]);
  });
});

describe('reception photo data URL (H63)', () => {
  it('accepts exactly 6 MB and rejects 6 MB + 1', () => {
    expect(parsePhotoDataUrl(url('image/png', pad(PNG, MAX_PHOTO_BYTES))).byteLength).toBe(MAX_PHOTO_BYTES);
    expect(() => parsePhotoDataUrl(url('image/png', pad(PNG, MAX_PHOTO_BYTES + 1)))).toThrow(/no puede superar/);
  });
  it('accepts image/jpg with JPEG bytes as jpg and rejects it with PNG bytes', () => {
    expect(parsePhotoDataUrl(url('image/jpg', Buffer.from('ffd8ffe000', 'hex'))).extension).toBe('jpg');
    expect(() => parsePhotoDataUrl(url('image/jpg', PNG))).toThrow('El contenido de la foto no coincide con su tipo de imagen');
  });
  it('accepts a JPEG with data after the end marker', () => {
    expect(() => parsePhotoDataUrl(url('image/jpeg', Buffer.from('ffd8ffe0ffd9000000', 'hex')))).not.toThrow();
  });
  it.each([
    ['png 7 bytes', 'image/png', PNG.subarray(0, 7)],
    ['jpeg 3 bytes', 'image/jpeg', Buffer.from('ffd8ff', 'hex')],
    ['webp truncated', 'image/webp', Buffer.from('RIFF0000WEB')],
    ['html as png', 'image/png', Buffer.from('<html><script>alert(1)</script></html>')],
    ['png as webp', 'image/webp', PNG],
    ['zero bytes as jpeg', 'image/jpeg', Buffer.alloc(16)],
  ])('rejects %s', (_l, mime, bytes) => {
    expect(() => parsePhotoDataUrl(url(mime, bytes))).toThrow('El contenido de la foto no coincide con su tipo de imagen');
  });
  it('returns exactly the decoded bytes it checked', () => {
    const bytes = Buffer.concat([PNG, Buffer.from([0, 255, 128, 7])]);
    expect(Buffer.from(parsePhotoDataUrl(url('image/png', bytes)).bytes)).toEqual(bytes);
  });
});

describe('LocalPhotoStorageAdapter.read references (H63)', () => {
  let directory: string;
  let storage: LocalPhotoStorageAdapter;
  const KEY = '0b8a4f8e-3c1d-4f7a-9a51-6f2f6f0c1a2b.png';
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'reception-photos-hardening-'));
    storage = new LocalPhotoStorageAdapter();
    (storage as unknown as { root: string }).root = directory;
    await writeFile(join(directory, 'secret.png'), PNG);
    await storage.store({ entityType: 'RECEPCION', extension: 'png', bytes: PNG });
    await writeFile(join(directory, 'receptions', KEY), PNG);
  });
  afterEach(async () => { await rm(directory, { recursive: true, force: true }); });
  it.each([
    '../secret.png', '..%2fsecret.png', '%2e%2e%2fsecret.png', '..\\secret.png',
    '/uploads/receptions/..\\secret.png', '/uploads/receptions/%2e%2e/secret.png',
    'C:\\Windows\\win.ini', '/etc/passwd', '/data/user/0/app/photos/r-1/1.jpg',
    `${KEY}\u0000.png`, `${KEY}\n`, `${KEY}/`, KEY.toUpperCase(), `./${KEY}`,
    `/uploads/receptions//${KEY}`, `\\uploads\\receptions\\${KEY}`,
    KEY.replace('.png', '.html'), KEY.replace('.png', '.jpeg'), '',
  ])('reads nothing for %j', async (reference) => {
    await expect(storage.read(reference)).resolves.toBeNull();
  });
  it('reads a key and its legacy public path', async () => {
    await expect(storage.read(KEY)).resolves.toEqual(PNG);
    await expect(storage.read(`/uploads/receptions/${KEY}`)).resolves.toEqual(PNG);
  });
});
