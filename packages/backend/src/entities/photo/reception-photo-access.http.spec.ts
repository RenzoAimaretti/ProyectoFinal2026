import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { CLIENT_USER_READER } from '../client/application/client.ports';
import { RECEPTION_REPOSITORY } from '../reception/application/reception.ports';
import { PHOTO_ATTACHMENT, PHOTO_REPOSITORY, PHOTO_STORAGE } from './application/photo.ports';
import { PhotoModule } from './photo.module';

const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const createdAt = new Date('2026-10-01T10:00:00.000Z');
type Row = { id: string; entityType: string; entityId: string; localPath: string; orderIndex: number; createdAt: Date };

describe('Reception photo file access by role and scope (H63)', () => {
  let app: INestApplication;
  const files = new Map<string, Uint8Array>([
    ['k-a.png', png], ['k-a2.png', png], ['k-html.png', Buffer.from('<html>')], ['k-diario.png', png],
  ]);
  const rows: Row[] = [
    { id: 'p-a', entityType: 'RECEPCION', entityId: 'reception-a', localPath: 'k-a.png', orderIndex: 0, createdAt },
    { id: 'p-a2', entityType: 'RECEPCION', entityId: 'reception-a2', localPath: 'k-a2.png', orderIndex: 0, createdAt },
    { id: 'p-html', entityType: 'RECEPCION', entityId: 'reception-a', localPath: 'k-html.png', orderIndex: 1, createdAt },
    { id: 'p-diario', entityType: 'PARTE_DIARIO', entityId: 'reception-a', localPath: 'k-diario.png', orderIndex: 0, createdAt },
    { id: 'p-mobile', entityType: 'RECEPCION', entityId: 'reception-a', localPath: '/data/user/0/x/photos/1.jpg', orderIndex: 2, createdAt },
  ];
  const storage = { store: jest.fn(), read: jest.fn((k: string) => Promise.resolve(files.get(k) ?? null)) };
  const repo = {
    findByEntity: jest.fn((t: string, e: string) => Promise.resolve(rows.filter((r) => r.entityType === t && r.entityId === e))),
    findInEntity: jest.fn((id: string, t: string, e: string) =>
      Promise.resolve(rows.find((r) => r.id === id && r.entityType === t && r.entityId === e) ?? null)),
    deleteFromEntity: jest.fn(),
  };
  const receptions: Record<string, { tenant: string; client: string }> = {
    'reception-a': { tenant: 'tenant-a', client: 'client-a' },
    'reception-a2': { tenant: 'tenant-a', client: 'client-a2' },
    'reception-b': { tenant: 'tenant-b', client: 'client-b' },
  };
  const receptionRepository = {
    findByIdForTenant: jest.fn((id: string, tenantId: string) =>
      Promise.resolve(receptions[id]?.tenant === tenantId ? { id, clientId: receptions[id].client } : null)),
    findByIdForClient: jest.fn((id: string, clientId: string) =>
      Promise.resolve(receptions[id]?.client === clientId ? { id, clientId } : null)),
  };
  const clientOf: Record<string, string | null> = { 'prod-a': 'client-a', 'prod-a2': 'client-a2', 'prod-x': null };
  const clientUserReader = {
    findClientIdByUserId: jest.fn(({ userId }: { userId: string }) => Promise.resolve(clientOf[userId] ?? null)),
  };
  const as = (role: string, tenant = 'tenant-a', user = 'u-1') => ({
    Authorization: 'Bearer t', 'x-role': role, 'x-tenant': tenant, 'x-user': user,
  });
  const get = (path: string, headers?: Record<string, string>) => {
    const r = request(app.getHttpServer() as Parameters<typeof request>[0]).get(path);
    return headers ? r.set(headers) : r;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [PhotoModule] })
      .overrideProvider(PrismaService).useValue({})
      .overrideProvider(PHOTO_STORAGE).useValue(storage)
      .overrideProvider(PHOTO_ATTACHMENT).useValue({ attachWithLimit: jest.fn() })
      .overrideProvider(PHOTO_REPOSITORY).useValue(repo)
      .overrideProvider(RECEPTION_REPOSITORY).useValue(receptionRepository)
      .overrideProvider(CLIENT_USER_READER).useValue(clientUserReader)
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: { switchToHttp: () => { getRequest: () => { headers: Record<string, string>; user?: unknown } } }) => {
          const req = ctx.switchToHttp().getRequest();
          if (req.headers.authorization !== 'Bearer t') throw new UnauthorizedException();
          req.user = { id: req.headers['x-user'], role: req.headers['x-role'], tenantId: req.headers['x-tenant'] };
          return true;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(() => storage.read.mockClear());

  it('unauthenticated → 401 without reading storage', async () => {
    await get('/receptions/reception-a/photos/p-a/file').expect(401);
    expect(storage.read).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'SUPERVISOR', 'OPERARIO'])('%s of the tenant → 200, same as list route', async (role) => {
    await get('/receptions/reception-a/photos', as(role)).expect(200);
    const res = await get('/receptions/reception-a/photos/p-a/file', as(role)).expect(200);
    expect(Buffer.from(res.body as Buffer)).toEqual(png);
    expect(res.headers['content-type']).toMatch(/^image\/png/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it.each(['ADMIN', 'SUPERVISOR', 'OPERARIO'])('%s of another tenant → 404 without reading storage', async (role) => {
    await get('/receptions/reception-a/photos', as(role, 'tenant-b')).expect(404);
    await get('/receptions/reception-a/photos/p-a/file', as(role, 'tenant-b')).expect(404);
    expect(storage.read).not.toHaveBeenCalled();
  });

  it('unknown role → 403 on both routes', async () => {
    await get('/receptions/reception-a/photos', as('INVITADO')).expect(403);
    await get('/receptions/reception-a/photos/p-a/file', as('INVITADO')).expect(403);
  });

  it('PRODUCTOR: own client 200, other client 404, unlinked 404, swapped photo id 404', async () => {
    await get('/receptions/reception-a/photos/p-a/file', as('PRODUCTOR', 'tenant-a', 'prod-a')).expect(200);
    await get('/receptions/reception-a/photos', as('PRODUCTOR', 'tenant-a', 'prod-a2')).expect(404);
    await get('/receptions/reception-a/photos/p-a/file', as('PRODUCTOR', 'tenant-a', 'prod-a2')).expect(404);
    await get('/receptions/reception-a/photos/p-a/file', as('PRODUCTOR', 'tenant-a', 'prod-x')).expect(404);
    storage.read.mockClear();
    await get('/receptions/reception-a/photos/p-a2/file', as('PRODUCTOR', 'tenant-a', 'prod-a')).expect(404);
    expect(storage.read).not.toHaveBeenCalled();
  });

  it('photo of another reception of the same tenant → 404, no read', async () => {
    await get('/receptions/reception-a/photos/p-a2/file', as('ADMIN')).expect(404);
    expect(storage.read).not.toHaveBeenCalled();
  });

  it('a PARTE_DIARIO photo whose entityId equals the reception id → 404', async () => {
    await get('/receptions/reception-a/photos/p-diario/file', as('ADMIN')).expect(404);
  });

  it('a stored file that is not an image → 404', async () => {
    await get('/receptions/reception-a/photos/p-html/file', as('ADMIN')).expect(404);
  });

  it('a row holding a mobile local path → 404', async () => {
    await get('/receptions/reception-a/photos/p-mobile/file', as('ADMIN')).expect(404);
  });

  it('unknown and encoded traversal photo ids → 404', async () => {
    await get('/receptions/reception-a/photos/nope/file', as('ADMIN')).expect(404);
    await get('/receptions/reception-a/photos/..%2F..%2Fk-a.png/file', as('ADMIN')).expect(404);
  });
});
