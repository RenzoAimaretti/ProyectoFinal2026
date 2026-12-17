import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { CLIENT_USER_READER } from '../client/application/client.ports';
import {
  PHOTO_ATTACHMENT,
  PHOTO_REPOSITORY,
  PHOTO_STORAGE,
} from '../photo/application/photo.ports';
import {
  AttachPhotoData,
  PhotoRecord,
  StorePhotoInput,
} from '../photo/application/photo.types';
import { PhotoLimitExceededError } from '../photo/domain/errors';
import {
  DAILY_REPORT_APPROVAL,
  DAILY_REPORT_CLIENT_READER,
  DAILY_REPORT_CLOCK,
  DAILY_REPORT_COMPANY_READER,
  DAILY_REPORT_INPUT_READER,
  DAILY_REPORT_REPOSITORY,
  DAILY_REPORT_TASK_READER,
  DAILY_REPORT_VALUATION_HOOK,
} from './application/daily-report.ports';
import { DailyReportModule } from './daily-report.module';

/**
 * S8.3: daily reports get what receptions have on the backend: upload with a
 * client photo id (S8.2), an authenticated file download, and a list that does
 * not expose the server path. Every route is scoped to the caller's company.
 */
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const pngDataUrl = `data:image/png;base64,${png.toString('base64')}`;
const createdAt = new Date('2026-10-01T10:00:00.000Z');
const PHOTO_ID = '7d4c3f2e-1b0a-4c9d-8e7f-6a5b4c3d2e1f';

describe('Daily report photos (HTTP, S8.3)', () => {
  let app: INestApplication;
  const files = new Map<string, Uint8Array>();
  const rows: PhotoRecord[] = [];

  const storage = {
    store: jest.fn((input: StorePhotoInput) => {
      const key = `daily-reports/0b8a4f8e-3c1d-4f7a-9a51-${String(files.size).padStart(12, '0')}.${input.extension}`;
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
  const reports: Record<string, string> = {
    'report-a': 'company-a',
    'report-a2': 'company-a',
    'report-b': 'company-b',
  };
  /** The client that owns the lot of each report (lot -> farm -> client). */
  const reportClients: Record<string, string> = {
    'report-a': 'client-a',
    'report-a2': 'client-x',
    'report-b': 'client-b',
  };
  const clientOfUser: Record<string, string> = {
    'owner-a': 'client-a',
    'owner-b': 'client-b',
  };
  const clientUserReader = {
    findClientIdByUserId: jest.fn(
      (scope: { userId: string; tenantId: string }) =>
        Promise.resolve(clientOfUser[scope.userId] ?? null),
    ),
  };
  const dailyReportRepository = {
    findByIdForClient: jest.fn((id: string, clientId: string) =>
      Promise.resolve(
        reportClients[id] === clientId
          ? { id, companyId: reports[id], items: [] }
          : null,
      ),
    ),
    create: jest.fn(),
    findAllByCompany: jest.fn(),
    reject: jest.fn(),
    findByIdForCompany: jest.fn((id: string, companyId: string) =>
      Promise.resolve(
        reports[id] === companyId
          ? { id, companyId, status: 'PENDIENTE_APROBACION', items: [] }
          : null,
      ),
    ),
  };
  const http = () =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);
  const as = (company = 'company-a', role = 'OPERARIO', user = 'user-1') => ({
    Authorization: 'Bearer isolated-test',
    'x-test-company': company,
    'x-test-role': role,
    'x-test-user': user,
  });
  const owner = (user: string) => as('company-of-nobody', 'PRODUCTOR', user);
  const upload = (
    reportId: string,
    body: Record<string, unknown>,
    headers = as(),
  ) => http().post(`/daily-reports/${reportId}/photos`).set(headers).send(body);
  const fillAlbum = (entityId: string, count: number) => {
    for (let index = 0; index < count; index += 1) {
      rows.push({
        id: `seed-${entityId}-${index}`,
        entityType: 'PARTE_DIARIO',
        entityId,
        localPath: `daily-reports/seed-${index}.png`,
        orderIndex: index,
        createdAt,
      });
    }
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [DailyReportModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(PHOTO_STORAGE)
      .useValue(storage)
      .overrideProvider(PHOTO_ATTACHMENT)
      .useValue(attachment)
      .overrideProvider(PHOTO_REPOSITORY)
      .useValue(photoRepository)
      .overrideProvider(DAILY_REPORT_REPOSITORY)
      .useValue(dailyReportRepository)
      .overrideProvider(DAILY_REPORT_COMPANY_READER)
      .useValue({})
      .overrideProvider(DAILY_REPORT_TASK_READER)
      .useValue({})
      .overrideProvider(DAILY_REPORT_INPUT_READER)
      .useValue({})
      .overrideProvider(DAILY_REPORT_CLIENT_READER)
      .useValue({})
      .overrideProvider(DAILY_REPORT_APPROVAL)
      .useValue({})
      .overrideProvider(DAILY_REPORT_CLOCK)
      .useValue({ now: () => new Date() })
      .overrideProvider(DAILY_REPORT_VALUATION_HOOK)
      .useValue({})
      .overrideProvider(CLIENT_USER_READER)
      .useValue(clientUserReader)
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
            id: req.headers['x-test-user'],
            role: req.headers['x-test-role'],
            tenantId: 'tenant-1',
            firmaId: req.headers['x-test-company'],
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
    rows.length = 0;
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('uploads a photo of a report of the caller company under the client id', async () => {
    const response = await upload('report-a', {
      id: PHOTO_ID,
      dataUrl: pngDataUrl,
      orderIndex: 1,
    }).expect(201);

    expect(response.body).toEqual({
      id: PHOTO_ID,
      entityType: 'PARTE_DIARIO',
      entityId: 'report-a',
      url: `/daily-reports/report-a/photos/${PHOTO_ID}/file`,
      orderIndex: 1,
      createdAt: createdAt.toISOString(),
    });
    expect(storage.store).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'PARTE_DIARIO', extension: 'png' }),
    );
  });

  it('keeps uploads without an id working', async () => {
    const response = await upload('report-a', { dataUrl: pngDataUrl }).expect(
      201,
    );

    expect((response.body as { url: string }).url).toBe(
      '/daily-reports/report-a/photos/server-1/file',
    );
  });

  it('answers a replay with the stored photo even with a full album', async () => {
    fillAlbum('report-a', 4);
    const first = await upload('report-a', {
      id: PHOTO_ID,
      dataUrl: pngDataUrl,
    }).expect(201);
    storage.store.mockClear();

    const replay = await upload('report-a', {
      id: PHOTO_ID,
      dataUrl: pngDataUrl,
    }).expect(201);

    expect(replay.body).toEqual(first.body);
    expect(storage.store).not.toHaveBeenCalled();
    expect(rows).toHaveLength(5);
  });

  it('rejects with 409 an id stored for another report', async () => {
    await upload('report-a', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(201);

    await upload('report-a2', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(
      409,
    );
    expect(rows).toHaveLength(1);
  });

  it("a replay of another company's photo id into the caller's report answers 409 and never returns that photo", async () => {
    await upload(
      'report-b',
      { id: PHOTO_ID, dataUrl: pngDataUrl },
      as('company-b'),
    ).expect(201);
    jest.clearAllMocks();

    const response = await upload('report-a', {
      id: PHOTO_ID,
      dataUrl: pngDataUrl,
    }).expect(409);

    const body = JSON.stringify(response.body);
    expect(body).not.toContain('report-b');
    expect(body).not.toContain(`/daily-reports/report-b/photos/${PHOTO_ID}/file`);
    // The replay lookup runs before any byte is written, so nothing is stored
    // and there is nothing to remove.
    expect(storage.store).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
    expect(rows).toHaveLength(1);
  });

  it.each([
    ['null', null],
    ['""', ''],
    ['123', 123],
  ])('rejects id %s with 400 and stores nothing', async (_label, id) => {
    await upload('report-a', { id, dataUrl: pngDataUrl }).expect(400);

    expect(storage.store).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });

  it('rejects with 400 an id that is not a UUID', async () => {
    await upload('report-a', { id: 'nope', dataUrl: pngDataUrl }).expect(400);

    expect(storage.store).not.toHaveBeenCalled();
  });

  it('rejects the sixth photo with 409 and leaves no file behind', async () => {
    fillAlbum('report-a', 5);

    await upload('report-a', { dataUrl: pngDataUrl }).expect(409);

    expect(storage.store).toHaveBeenCalledTimes(1);
    expect(files.size).toBe(0);
  });

  it('rejects a non-image body with 400 and stores nothing', async () => {
    await upload('report-a', {
      dataUrl: `data:image/png;base64,${Buffer.from('<html>').toString('base64')}`,
    }).expect(400);

    expect(storage.store).not.toHaveBeenCalled();
  });

  it('lists the album without the server path', async () => {
    await upload('report-a', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(201);

    const listed = await http()
      .get('/daily-reports/report-a/photos')
      .set(as())
      .expect(200);

    expect(listed.body).toEqual([
      {
        id: PHOTO_ID,
        entityType: 'PARTE_DIARIO',
        entityId: 'report-a',
        url: `/daily-reports/report-a/photos/${PHOTO_ID}/file`,
        orderIndex: 0,
        createdAt: createdAt.toISOString(),
      },
    ]);
  });

  it('serves the file to an authenticated user of the report company', async () => {
    await upload('report-a', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(201);

    const downloaded = await http()
      .get(`/daily-reports/report-a/photos/${PHOTO_ID}/file`)
      .set(as())
      .expect(200);

    expect(downloaded.body).toEqual(png);
    expect(downloaded.headers['content-type']).toMatch(/^image\/png/);
    expect(downloaded.headers['cache-control']).toBe('private, no-store');
    expect(downloaded.headers['x-content-type-options']).toBe('nosniff');
  });

  it('answers 404 to another company and never touches the album or the file', async () => {
    await upload('report-a', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(201);
    jest.clearAllMocks();
    const other = as('company-b');

    await upload('report-a', { dataUrl: pngDataUrl }, other).expect(404);
    await http().get('/daily-reports/report-a/photos').set(other).expect(404);
    await http()
      .get(`/daily-reports/report-a/photos/${PHOTO_ID}/file`)
      .set(other)
      .expect(404);

    expect(storage.store).not.toHaveBeenCalled();
    expect(storage.read).not.toHaveBeenCalled();
    expect(photoRepository.findByEntity).not.toHaveBeenCalled();
    expect(photoRepository.findInEntity).not.toHaveBeenCalled();
  });

  it('answers 404 for a photo of another report of the same company', async () => {
    await upload('report-a', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(201);

    await http()
      .get(`/daily-reports/report-a2/photos/${PHOTO_ID}/file`)
      .set(as())
      .expect(404);
  });

  it('requires authentication for the file', async () => {
    await http()
      .get(`/daily-reports/report-a/photos/${PHOTO_ID}/file`)
      .expect(401);
  });

  it.each(['ADMIN', 'SUPERVISOR', 'OPERARIO'])(
    'keeps the company scope for a %s reading a file',
    async (role) => {
      await upload('report-a', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(
        201,
      );

      await http()
        .get(`/daily-reports/report-a/photos/${PHOTO_ID}/file`)
        .set(as('company-a', role))
        .expect(200);
      await http()
        .get(`/daily-reports/report-a/photos/${PHOTO_ID}/file`)
        .set(as('company-b', role))
        .expect(404);
      expect(clientUserReader.findClientIdByUserId).not.toHaveBeenCalled();
      expect(dailyReportRepository.findByIdForClient).not.toHaveBeenCalled();
    },
  );

  describe('the field owner (PRODUCTOR, S8.7)', () => {
    it("reads a photo of a report on their own client's lot", async () => {
      await upload('report-a', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(
        201,
      );

      const downloaded = await http()
        .get(`/daily-reports/report-a/photos/${PHOTO_ID}/file`)
        .set(owner('owner-a'))
        .expect(200);

      expect(downloaded.body).toEqual(png);
      expect(downloaded.headers['cache-control']).toBe('private, no-store');
      expect(clientUserReader.findClientIdByUserId).toHaveBeenCalledWith({
        userId: 'owner-a',
        tenantId: 'tenant-1',
      });
      expect(dailyReportRepository.findByIdForCompany).not.toHaveBeenCalledWith(
        'report-a',
        'company-of-nobody',
      );
    });

    it("answers 404 for another client's report and never reads the file", async () => {
      await upload(
        'report-b',
        { id: PHOTO_ID, dataUrl: pngDataUrl },
        as('company-b'),
      ).expect(201);
      jest.clearAllMocks();

      await http()
        .get(`/daily-reports/report-b/photos/${PHOTO_ID}/file`)
        .set(owner('owner-a'))
        .expect(404);

      expect(storage.read).not.toHaveBeenCalled();
      expect(photoRepository.findInEntity).not.toHaveBeenCalled();
    });

    it('answers 404 for a photo of another report, even of the same company', async () => {
      await upload('report-a2', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(
        201,
      );

      await http()
        .get(`/daily-reports/report-a2/photos/${PHOTO_ID}/file`)
        .set(owner('owner-a'))
        .expect(404);
      await http()
        .get(`/daily-reports/report-a/photos/${PHOTO_ID}/file`)
        .set(owner('owner-a'))
        .expect(404);
    });

    it('answers 404 for an unknown photo of their own report', async () => {
      await http()
        .get(`/daily-reports/report-a/photos/${PHOTO_ID}/file`)
        .set(owner('owner-a'))
        .expect(404);
    });

    it('answers 404 when the user is not linked to a client', async () => {
      await upload('report-a', { id: PHOTO_ID, dataUrl: pngDataUrl }).expect(
        201,
      );
      jest.clearAllMocks();

      await http()
        .get(`/daily-reports/report-a/photos/${PHOTO_ID}/file`)
        .set(owner('stranger'))
        .expect(404);

      expect(dailyReportRepository.findByIdForClient).not.toHaveBeenCalled();
      expect(storage.read).not.toHaveBeenCalled();
    });

    it.each([
      ['get', '/daily-reports'],
      ['get', '/daily-reports/report-a'],
      ['post', '/daily-reports'],
      ['post', '/daily-reports/report-a/approve'],
      ['post', '/daily-reports/report-a/reject'],
    ] as const)('is forbidden on %s %s', async (method, path) => {
      await http()[method](path).set(owner('owner-a')).send({}).expect(403);

      expect(dailyReportRepository.findByIdForClient).not.toHaveBeenCalled();
    });

    it('never falls back to the company scope', async () => {
      await upload(
        'report-b',
        { id: PHOTO_ID, dataUrl: pngDataUrl },
        as('company-b'),
      ).expect(201);
      jest.clearAllMocks();

      await http()
        .get(`/daily-reports/report-b/photos/${PHOTO_ID}/file`)
        .set(as('company-b', 'PRODUCTOR', 'owner-a'))
        .expect(404);

      expect(dailyReportRepository.findByIdForCompany).not.toHaveBeenCalled();
      expect(storage.read).not.toHaveBeenCalled();
    });

    it('ignores a clientId passed by query or header', async () => {
      await upload(
        'report-b',
        { id: PHOTO_ID, dataUrl: pngDataUrl },
        as('company-b'),
      ).expect(201);
      jest.clearAllMocks();

      await http()
        .get(`/daily-reports/report-b/photos/${PHOTO_ID}/file?clientId=client-b`)
        .set({ ...owner('owner-a'), 'x-client-id': 'client-b' })
        .expect(404);

      expect(storage.read).not.toHaveBeenCalled();
      expect(dailyReportRepository.findByIdForClient).not.toHaveBeenCalledWith(
        expect.anything(),
        'client-b',
      );
    });

    it('forbids a lower-case productor role', async () => {
      await http()
        .get(`/daily-reports/report-a/photos/${PHOTO_ID}/file`)
        .set(as('company-a', 'productor', 'owner-a'))
        .expect(403);
    });

    it('still cannot upload or list photos', async () => {
      await upload('report-a', { dataUrl: pngDataUrl }, owner('owner-a')).expect(
        403,
      );
      await http()
        .get('/daily-reports/report-a/photos')
        .set(owner('owner-a'))
        .expect(403);

      expect(storage.store).not.toHaveBeenCalled();
    });
  });
});
