import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { CLIENT_USER_READER } from '../client/application/client.ports';
import { RECEPTION_REPOSITORY } from '../reception/application/reception.ports';
import {
  PHOTO_ATTACHMENT,
  PHOTO_REPOSITORY,
  PHOTO_STORAGE,
} from './application/photo.ports';
import { AttachPhotoData, StorePhotoInput } from './application/photo.types';
import { PhotoModule } from './photo.module';

/**
 * H63: reception photos are checked by content on upload and are only served
 * through an authenticated, tenant-scoped route; nothing under `/uploads` is
 * public any more.
 */
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const dataUrl = (mime: string, bytes: Buffer) =>
  `data:${mime};base64,${bytes.toString('base64')}`;
const createdAt = new Date('2026-10-01T10:00:00.000Z');

describe('Reception photos (HTTP, H63)', () => {
  let app: INestApplication;
  const files = new Map<string, Uint8Array>();
  const albums: Array<AttachPhotoData & { id: string; createdAt: Date }> = [];

  const storage = {
    store: jest.fn((input: StorePhotoInput) => {
      const key = `0b8a4f8e-3c1d-4f7a-9a51-6f2f6f0c1a2${files.size}.${input.extension}`;
      files.set(key, input.bytes);
      return Promise.resolve(key);
    }),
    read: jest.fn((key: string) => Promise.resolve(files.get(key) ?? null)),
  };
  const attachment = {
    attachWithLimit: jest.fn((data: AttachPhotoData) => {
      const photo = { ...data, id: `photo-${albums.length + 1}`, createdAt };
      albums.push(photo);
      return Promise.resolve(photo);
    }),
  };
  const photoRepository = {
    findByEntity: jest.fn((entityType: string, entityId: string) =>
      Promise.resolve(
        albums.filter(
          (photo) =>
            photo.entityType === entityType && photo.entityId === entityId,
        ),
      ),
    ),
    findInEntity: jest.fn((id: string, entityType: string, entityId: string) =>
      Promise.resolve(
        albums.find(
          (photo) =>
            photo.id === id &&
            photo.entityType === entityType &&
            photo.entityId === entityId,
        ) ?? null,
      ),
    ),
    deleteFromEntity: jest.fn(),
  };
  const receptionRepository = {
    findByIdForTenant: jest.fn((id: string, tenantId: string) =>
      Promise.resolve(
        ['reception-a', 'reception-a2'].includes(id) && tenantId === 'tenant-a'
          ? { id, clientId: 'client-a' }
          : null,
      ),
    ),
    findByIdForClient: jest.fn((id: string, clientId: string) =>
      Promise.resolve(
        id === 'reception-a' && clientId === 'client-a'
          ? { id, clientId }
          : null,
      ),
    ),
  };
  const http = () =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);
  const asTenant = (tenant = 'tenant-a') => ({
    Authorization: 'Bearer isolated-test',
    'x-test-tenant': tenant,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PhotoModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(PHOTO_STORAGE)
      .useValue(storage)
      .overrideProvider(PHOTO_ATTACHMENT)
      .useValue(attachment)
      .overrideProvider(PHOTO_REPOSITORY)
      .useValue(photoRepository)
      .overrideProvider(RECEPTION_REPOSITORY)
      .useValue(receptionRepository)
      .overrideProvider(CLIENT_USER_READER)
      .useValue({ findClientIdByUserId: jest.fn() })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: {
          switchToHttp: () => {
            getRequest: () => {
              headers: Record<string, string>;
              user?: unknown;
            };
          };
        }) => {
          const req = context.switchToHttp().getRequest();
          if (req.headers.authorization !== 'Bearer isolated-test')
            throw new UnauthorizedException();
          req.user = {
            id: 'user-1',
            role: 'ADMIN',
            tenantId: req.headers['x-test-tenant'],
          };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    files.clear();
    albums.length = 0;
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('rejects a non-image body labelled image/png with 400 and stores nothing', async () => {
    const response = await http()
      .post('/receptions/reception-a/photos')
      .set(asTenant())
      .send({ dataUrl: dataUrl('image/png', Buffer.from('<html>x</html>')) })
      .expect(400);

    expect((response.body as { message: string }).message).toBe(
      'El contenido de la foto no coincide con su tipo de imagen',
    );
    expect(storage.store).not.toHaveBeenCalled();
    expect(attachment.attachWithLimit).not.toHaveBeenCalled();
  });

  it('accepts a real PNG and answers the authenticated photo route as its URL', async () => {
    const response = await http()
      .post('/receptions/reception-a/photos')
      .set(asTenant())
      .send({ dataUrl: dataUrl('image/png', png) })
      .expect(201);

    expect((response.body as { url: string }).url).toBe(
      '/receptions/reception-a/photos/photo-1/file',
    );
    const listed = await http()
      .get('/receptions/reception-a/photos')
      .set(asTenant())
      .expect(200);
    const urls = (listed.body as Array<{ url: string }>).map(
      (photo) => photo.url,
    );
    expect(urls).toEqual(['/receptions/reception-a/photos/photo-1/file']);
  });

  it('serves the photo only to an authenticated user of the reception tenant', async () => {
    await http()
      .post('/receptions/reception-a/photos')
      .set(asTenant())
      .send({ dataUrl: dataUrl('image/png', png) })
      .expect(201);
    storage.read.mockClear();

    await http().get('/receptions/reception-a/photos/photo-1/file').expect(401);
    await http()
      .get('/receptions/reception-a/photos/photo-1/file')
      .set(asTenant('tenant-b'))
      .expect(404);
    await http()
      .get('/receptions/reception-a2/photos/photo-1/file')
      .set(asTenant())
      .expect(404);
    expect(storage.read).not.toHaveBeenCalled();

    const downloaded = await http()
      .get('/receptions/reception-a/photos/photo-1/file')
      .set(asTenant())
      .expect(200);
    expect(downloaded.body).toEqual(png);
    expect(downloaded.headers['content-type']).toMatch(/^image\/png/);
    expect(downloaded.headers['cache-control']).toBe('private, no-store');
    expect(downloaded.headers['x-content-type-options']).toBe('nosniff');
  });

  it('no longer exposes uploaded files as public static assets', () => {
    const main = readFileSync(join(process.cwd(), 'src/main.ts'), 'utf8');

    expect(main).not.toContain('useStaticAssets');
    expect(main).not.toContain("'/uploads'");
  });
});
