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
import {
  AttachPhotoData,
  PhotoRecord,
  StorePhotoInput,
} from './application/photo.types';
import { PhotoLimitExceededError } from './domain/errors';
import { PhotoModule } from './photo.module';

/**
 * S8.2: the phone sends its own photo id, so a retried upload of the same
 * photo returns the stored one instead of creating a second photo or using
 * another of the five slots.
 */
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const pngDataUrl = `data:image/png;base64,${png.toString('base64')}`;
const createdAt = new Date('2026-10-01T10:00:00.000Z');
const PHOTO_ID = '7d4c3f2e-1b0a-4c9d-8e7f-6a5b4c3d2e1f';

describe('Reception photo upload with a client photo id (HTTP, S8.2)', () => {
  let app: INestApplication;
  const files = new Map<string, Uint8Array>();
  const rows: PhotoRecord[] = [];

  const storage = {
    store: jest.fn((input: StorePhotoInput) => {
      const key = `0b8a4f8e-3c1d-4f7a-9a51-${String(files.size).padStart(12, '0')}.${input.extension}`;
      files.set(key, input.bytes);
      return Promise.resolve(key);
    }),
    read: jest.fn((key: string) => Promise.resolve(files.get(key) ?? null)),
    remove: jest.fn((key: string) => {
      files.delete(key);
      return Promise.resolve();
    }),
  };
  const attachment = {
    attachWithLimit: jest.fn((data: AttachPhotoData) => {
      const album = rows.filter(
        (row) =>
          row.entityType === data.entityType && row.entityId === data.entityId,
      );
      if (album.length >= 5) {
        return Promise.reject(
          new PhotoLimitExceededError(data.entityType, data.entityId, 5),
        );
      }
      const photo: PhotoRecord = {
        ...data,
        id: data.id ?? `server-${rows.length + 1}`,
        createdAt,
      };
      rows.push(photo);
      return Promise.resolve(photo);
    }),
  };
  const photoRepository = {
    findById: jest.fn((id: string) =>
      Promise.resolve(rows.find((row) => row.id === id) ?? null),
    ),
    findByEntity: jest.fn((entityType: string, entityId: string) =>
      Promise.resolve(
        rows.filter(
          (row) => row.entityType === entityType && row.entityId === entityId,
        ),
      ),
    ),
    findInEntity: jest.fn((id: string, entityType: string, entityId: string) =>
      Promise.resolve(
        rows.find(
          (row) =>
            row.id === id &&
            row.entityType === entityType &&
            row.entityId === entityId,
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
    findByIdForClient: jest.fn(),
  };
  const http = () =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);
  const auth = { Authorization: 'Bearer isolated-test' };
  const upload = (receptionId: string, body: Record<string, unknown>) =>
    http().post(`/receptions/${receptionId}/photos`).set(auth).send(body);
  const fillAlbum = (entityId: string, count: number) => {
    for (let index = 0; index < count; index += 1) {
      rows.push({
        id: `seed-${entityId}-${index}`,
        entityType: 'RECEPCION',
        entityId,
        localPath: `seed-${index}.png`,
        orderIndex: index,
        createdAt,
      });
    }
  };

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
          req.user = { id: 'user-1', role: 'OPERARIO', tenantId: 'tenant-a' };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    files.clear();
    rows.length = 0;
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('stores the photo under the id the phone sent', async () => {
    const response = await upload('reception-a', {
      id: PHOTO_ID,
      dataUrl: pngDataUrl,
      orderIndex: 2,
    }).expect(201);

    expect(response.body).toEqual({
      id: PHOTO_ID,
      entityType: 'RECEPCION',
      entityId: 'reception-a',
      url: `/receptions/reception-a/photos/${PHOTO_ID}/file`,
      orderIndex: 2,
      createdAt: createdAt.toISOString(),
    });
  });

  it('answers a replay with the stored photo, writing no file and no row', async () => {
    const first = await upload('reception-a', {
      id: PHOTO_ID,
      dataUrl: pngDataUrl,
    }).expect(201);
    storage.store.mockClear();
    attachment.attachWithLimit.mockClear();

    const replay = await upload('reception-a', {
      id: PHOTO_ID,
      dataUrl: pngDataUrl,
    }).expect(201);

    expect(replay.body).toEqual(first.body);
    expect(rows).toHaveLength(1);
    expect(files.size).toBe(1);
    expect(storage.store).not.toHaveBeenCalled();
    expect(attachment.attachWithLimit).not.toHaveBeenCalled();
  });

  it('answers a replay even when the album already holds five photos', async () => {
    fillAlbum('reception-a', 4);
    await upload('reception-a', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(
      201,
    );

    const replay = await upload('reception-a', {
      id: PHOTO_ID,
      dataUrl: pngDataUrl,
    }).expect(201);

    expect((replay.body as { id: string }).id).toBe(PHOTO_ID);
    expect(rows).toHaveLength(5);
  });

  it('rejects with 409 an id already stored for another reception', async () => {
    await upload('reception-a', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(
      201,
    );
    storage.store.mockClear();

    await upload('reception-a2', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(
      409,
    );

    expect(storage.store).not.toHaveBeenCalled();
    expect(rows).toHaveLength(1);
  });

  it('rejects with 400 an id that is not a UUID and stores nothing', async () => {
    await upload('reception-a', { id: 'photo-1', dataUrl: pngDataUrl }).expect(
      400,
    );

    expect(storage.store).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });

  it('leaves no stored file behind when the full album rejects a new photo', async () => {
    fillAlbum('reception-a', 5);

    await upload('reception-a', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(
      409,
    );
    await upload('reception-a', { dataUrl: pngDataUrl }).expect(409);

    expect(storage.store).toHaveBeenCalledTimes(2);
    expect(files.size).toBe(0);
  });

  it('keeps uploads without an id working with a server-made id', async () => {
    const response = await upload('reception-a', {
      dataUrl: pngDataUrl,
    }).expect(201);

    expect((response.body as { id: string }).id).toBe('server-1');
    expect(photoRepository.findById).not.toHaveBeenCalled();
    expect(response.body).not.toHaveProperty('localPath');
  });
});
