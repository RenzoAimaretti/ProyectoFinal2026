import { PrismaClientRepository } from './prisma-client.repository';

describe('PrismaClientRepository', () => {
  const prisma = {
    client: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findFirstOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  const repository = new PrismaClientRepository(prisma as never);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('scopes list, read and duplicate checks by tenantId', async () => {
    prisma.client.findMany.mockResolvedValue([{ id: 'client-1' }]);
    prisma.client.findFirst.mockResolvedValue({ id: 'client-1' });

    await expect(repository.findAllByTenantId('tenant-1')).resolves.toEqual([
      { id: 'client-1' },
    ]);
    await expect(
      repository.findByIdForTenant('client-1', 'tenant-1'),
    ).resolves.toEqual({ id: 'client-1' });
    await expect(
      repository.findByNameAndTenantId('Acme S.A.', 'tenant-1'),
    ).resolves.toEqual({ id: 'client-1' });

    expect(prisma.client.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1' },
    });
    expect(prisma.client.findFirst).toHaveBeenCalledWith({
      where: { id: 'client-1', tenantId: 'tenant-1' },
    });
    expect(prisma.client.findFirst).toHaveBeenCalledWith({
      where: { name: 'Acme S.A.', tenantId: 'tenant-1' },
    });
  });

  it('looks up a linked client only within the caller tenant', async () => {
    prisma.client.findFirst.mockResolvedValue({ id: 'client-1' });

    await expect(repository.findClientIdByUserId({
      userId: 'user-1', tenantId: 'tenant-1',
    })).resolves.toBe('client-1');

    expect(prisma.client.findFirst).toHaveBeenCalledWith({
      where: { userId: 'user-1', tenantId: 'tenant-1' },
      select: { id: true },
    });
  });

  it('scopes a linked client read to both user and tenant', async () => {
    prisma.client.findFirst.mockResolvedValue({ id: 'client-1' });

    await repository.findByUserId({ userId: 'user-1', tenantId: 'tenant-1' });

    expect(prisma.client.findFirst).toHaveBeenCalledWith({
      where: { userId: 'user-1', tenantId: 'tenant-1' },
    });
  });

  it('scopes profile reads to both user and tenant', async () => {
    prisma.client.findFirst.mockResolvedValue(null);

    await repository.findProfileByUserId({ userId: 'user-1', tenantId: 'tenant-1' });

    expect(prisma.client.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', tenantId: 'tenant-1' },
      }),
    );
  });

  it('scopes profile writes to both user and tenant', async () => {
    prisma.client.findFirst.mockResolvedValue(null);

    await expect(repository.updateProfileForUserId(
      { userId: 'user-1', tenantId: 'tenant-1' },
      { phone: '999' },
    )).rejects.toThrow();

    expect(prisma.client.findFirst).toHaveBeenCalledWith({
      where: { userId: 'user-1', tenantId: 'tenant-1' },
      select: { id: true },
    });
    expect(prisma.client.update).not.toHaveBeenCalled();
  });

  it('also guards the profile write against a changed client link', async () => {
    prisma.client.findFirst.mockResolvedValue({ id: 'client-1' });
    prisma.client.updateMany.mockResolvedValue({ count: 0 });

    await expect(repository.updateProfileForUserId(
      { userId: 'user-1', tenantId: 'tenant-1' }, { phone: '999' },
    )).rejects.toThrow('Client linked to user user-1 not found');

    expect(prisma.client.updateMany).toHaveBeenCalledWith({
      where: { id: 'client-1', userId: 'user-1', tenantId: 'tenant-1' },
      data: { phone: '999' },
    });
  });

  it('re-reads the profile in the same scope after a successful write', async () => {
    prisma.client.findFirst
      .mockResolvedValueOnce({ id: 'client-1' })
      .mockResolvedValueOnce({ id: 'client-1', farms: [], user: { email: 'a@b.test' } });
    prisma.client.updateMany.mockResolvedValue({ count: 1 });
    const scope = { userId: 'user-1', tenantId: 'tenant-1' };

    await expect(repository.updateProfileForUserId(scope, { phone: '999' }))
      .resolves.toMatchObject({ id: 'client-1', email: 'a@b.test' });

    expect(prisma.client.updateMany).toHaveBeenCalledWith({
      where: { id: 'client-1', userId: 'user-1', tenantId: 'tenant-1' },
      data: { phone: '999' },
    });
    expect(prisma.client.findFirst).toHaveBeenNthCalledWith(2,
      expect.objectContaining({ where: { userId: 'user-1', tenantId: 'tenant-1' } }),
    );
  });

  it('creates with the explicit tenant provided by the use case', async () => {
    prisma.client.create.mockResolvedValue({ id: 'client-2' });

    await expect(
      repository.create({
        tenantId: 'tenant-1',
        name: 'Acme S.A.',
        cuit: '30-12345678-9',
      }),
    ).resolves.toEqual({ id: 'client-2' });

    expect(prisma.client.create).toHaveBeenCalledWith({
      data: {
        tenantId: 'tenant-1',
        name: 'Acme S.A.',
        cuit: '30-12345678-9',
      },
    });
  });

  it('applies the update atomically within the tenant scope', async () => {
    prisma.client.updateMany.mockResolvedValue({ count: 1 });
    prisma.client.findFirstOrThrow.mockResolvedValue({ id: 'client-1' });

    await expect(
      repository.updateForTenant('client-1', 'tenant-1', { name: 'New name' }),
    ).resolves.toEqual({ id: 'client-1' });

    expect(prisma.client.updateMany).toHaveBeenCalledWith({
      where: { id: 'client-1', tenantId: 'tenant-1' },
      data: { name: 'New name' },
    });
    expect(prisma.client.findFirstOrThrow).toHaveBeenCalledWith({
      where: { id: 'client-1', tenantId: 'tenant-1' },
    });
    expect(prisma.client.update).not.toHaveBeenCalled();
  });

  it('refuses to update a client outside the caller tenant', async () => {
    prisma.client.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      repository.updateForTenant('client-1', 'tenant-2', { name: 'New name' }),
    ).rejects.toThrow('Client with id client-1 not found for tenant tenant-2');

    expect(prisma.client.updateMany).toHaveBeenCalledWith({
      where: { id: 'client-1', tenantId: 'tenant-2' },
      data: { name: 'New name' },
    });
    expect(prisma.client.findFirstOrThrow).not.toHaveBeenCalled();
    expect(prisma.client.update).not.toHaveBeenCalled();
  });
});
