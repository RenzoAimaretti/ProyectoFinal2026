import { PrismaClientDashboardReader } from './prisma-client-dashboard.reader';

describe('PrismaClientDashboardReader', () => {
  const prisma = {
    client: { findFirst: jest.fn() },
    farm: { findMany: jest.fn() },
    lot: { findMany: jest.fn() },
    dailyReport: { findMany: jest.fn() },
    task: { findMany: jest.fn() },
    recipe: { findMany: jest.fn() },
    reception: { findMany: jest.fn() },
    photo: { findMany: jest.fn() },
  };

  const reader = new PrismaClientDashboardReader(prisma as never);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns null when the client does not exist or is deleted', async () => {
    prisma.client.findFirst.mockResolvedValue(null);

    await expect(reader.readClientSourceData('client-9')).resolves.toBeNull();
    expect(prisma.farm.findMany).not.toHaveBeenCalled();
  });

  it('queries strictly approved reports for the client and scopes photos to those report ids', async () => {
    prisma.client.findFirst.mockResolvedValue({
      id: 'client-1',
      name: 'Eliggi Producciones',
    });
    prisma.farm.findMany.mockResolvedValue([
      { id: 'farm-1', name: 'Agro-Sur', location: null, surface: 100 },
    ]);
    prisma.lot.findMany.mockResolvedValue([
      {
        id: 'lot-1',
        farmId: 'farm-1',
        name: 'Lote 1',
        coords: null,
        polygon: null,
        area: 100,
        crop: 'Soja',
        campaign: '2025/2026',
        active: true,
      },
    ]);
    prisma.dailyReport.findMany
      .mockResolvedValueOnce([
        {
          id: 'rep-approved',
          lotId: 'lot-1',
          laborTypeId: 'lt-1',
          date: new Date('2026-09-05T00:00:00.000Z'),
          hectares: 100,
          hours: 5,
          crop: 'Soja',
          campaign: '2025/2026',
          harvestedKg: null,
          approvedAt: new Date('2026-09-05T12:00:00.000Z'),
          company: { name: 'Eliggi' },
          laborType: { name: 'Siembra', kind: 'SIEMBRA' },
          lot: { name: 'Lote 1', farmId: 'farm-1', farm: { name: 'Agro-Sur' } },
          items: [],
        },
      ])
      .mockResolvedValueOnce([
        {
          lotId: 'lot-1',
          date: new Date('2026-09-05T00:00:00.000Z'),
          laborType: { kind: 'SIEMBRA' },
        },
      ]);
    prisma.task.findMany.mockResolvedValue([]);
    prisma.recipe.findMany.mockResolvedValue([]);
    prisma.reception.findMany.mockResolvedValue([]);
    prisma.photo.findMany.mockResolvedValue([
      {
        id: 'ph-1',
        entityId: 'rep-approved',
        orderIndex: 0,
      },
    ]);

    const result = await reader.readClientSourceData('client-1');

    expect(prisma.dailyReport.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: {
          status: 'APROBADO',
          lot: { deleted: false, farm: { clientId: 'client-1', deleted: false } },
        },
      }),
    );
    expect(prisma.photo.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          entityType: 'PARTE_DIARIO',
          entityId: { in: ['rep-approved'] },
        },
      }),
    );
    expect(result?.approvedReports).toHaveLength(1);
    expect(result?.approvedReports[0].photos).toEqual([
      {
        id: 'ph-1',
        entityId: 'rep-approved',
        url: '/daily-reports/rep-approved/photos/ph-1/file',
        orderIndex: 0,
      },
    ]);
    // S8.7: the stored file key never leaves the database.
    const photoQuery = prisma.photo.findMany.mock.calls[0][0] as {
      select: Record<string, unknown>;
    };
    expect(photoQuery.select).not.toHaveProperty('localPath');
  });
});
