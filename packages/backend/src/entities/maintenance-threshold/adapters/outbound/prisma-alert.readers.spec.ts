import { PrismaAlertServiceReader, PrismaAlertUsageReader } from './prisma-alert.readers';

describe('PrismaAlertServiceReader', () => {
  it('reads the last maintenance per machine and leaves repairs out', async () => {
    const date = new Date('2026-09-03T17:00:00.000Z');
    const groupBy = jest.fn().mockResolvedValue([{ machineId: 'm1', _max: { date } }]);
    const reader = new PrismaAlertServiceReader({ machineActivity: { groupBy } } as never);

    await expect(reader.lastServices('a')).resolves.toEqual([{ machineId: 'm1', date }]);

    expect(groupBy).toHaveBeenCalledWith({
      by: ['machineId'],
      where: { type: 'MANTENIMIENTO', machine: { companyId: 'a' } },
      _max: { date: true },
    });
  });
});

describe('PrismaAlertUsageReader', () => {
  const setup = (rows: unknown[] = []) => {
    const groupBy = jest.fn().mockResolvedValue(rows);
    return { groupBy, reader: new PrismaAlertUsageReader({ machineUsage: { groupBy } } as never) };
  };

  it('adds up the usage dated after the day of each maintenance', async () => {
    const { groupBy, reader } = setup([
      { machineId: 'm1', _sum: { usageHours: 4, hectares: null } },
    ]);
    const date = new Date('2026-09-03T17:00:00.000Z');

    await expect(reader.totalsSinceService('a', [{ machineId: 'm1', date }])).resolves.toEqual([
      { machineId: 'm1', usageHours: 4, hectares: 0 },
    ]);

    expect(groupBy).toHaveBeenCalledWith({
      by: ['machineId'],
      where: {
        machine: { companyId: 'a' },
        OR: [
          { machineId: 'm1', workDate: { gt: new Date('2026-09-03T00:00:00.000Z') } },
          { machineId: 'm1', workDate: null, createdAt: { gte: new Date('2026-09-04T03:00:00.000Z') } },
        ],
      },
      _sum: { usageHours: true, hectares: true },
    });
  });

  it('takes the day of the maintenance in Argentina, not in UTC', async () => {
    const { groupBy, reader } = setup();

    // 22:30 of September 3rd in Argentina.
    await reader.totalsSinceService('a', [
      { machineId: 'm1', date: new Date('2026-09-04T01:30:00.000Z') },
    ]);

    expect(groupBy.mock.calls[0][0].where.OR[0].workDate).toEqual({
      gt: new Date('2026-09-03T00:00:00.000Z'),
    });
  });

  it('does not query when no machine had a maintenance', async () => {
    const { groupBy, reader } = setup();

    await expect(reader.totalsSinceService('a', [])).resolves.toEqual([]);

    expect(groupBy).not.toHaveBeenCalled();
  });
});
