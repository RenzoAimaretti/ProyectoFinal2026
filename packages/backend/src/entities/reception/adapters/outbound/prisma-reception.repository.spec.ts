import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import {
  CreateReceptionData,
  ReceptionRecord,
} from '../../application/reception.types';
import { PrismaReceptionRepository } from './prisma-reception.repository';

const persistedReception = {
  id: 'reception-1',
  clientId: 'client-1',
  date: new Date('2026-04-01T00:00:00.000Z'),
  status: 'PENDIENTE_VALIDACION',
  rejectionReason: null,
  validatedBy: null,
  validatedAt: null,
  createdAt: new Date('2026-04-01T10:00:00.000Z'),
  updatedAt: new Date('2026-04-01T10:00:00.000Z'),
  items: [
    {
      id: 'item-1',
      receptionId: 'reception-1',
      inputId: 'input-1',
      quantity: 10,
      validatedQuantity: null,
      unit: 'L',
    },
    {
      id: 'item-2',
      receptionId: 'reception-1',
      inputId: 'input-2',
      quantity: 4,
      validatedQuantity: null,
      unit: 'kg',
    },
  ],
};

const expectedRecord: ReceptionRecord = {
  id: 'reception-1',
  clientId: 'client-1',
  date: new Date('2026-04-01T00:00:00.000Z'),
  status: 'PENDIENTE_VALIDACION',
  rejectionReason: null,
  validatedBy: null,
  validatedAt: null,
  createdAt: new Date('2026-04-01T10:00:00.000Z'),
  updatedAt: new Date('2026-04-01T10:00:00.000Z'),
  photos: [],
  items: [
    {
      id: 'item-1',
      receptionId: 'reception-1',
      inputId: 'input-1',
      quantity: 10,
      validatedQuantity: null,
      quantityVariance: null,
      unit: 'L',
    },
    {
      id: 'item-2',
      receptionId: 'reception-1',
      inputId: 'input-2',
      quantity: 4,
      validatedQuantity: null,
      quantityVariance: null,
      unit: 'kg',
    },
  ],
};

const expectedInclude = {
  client: { select: { name: true } },
  items: {
    orderBy: [{ id: 'asc' }],
    include: { input: { select: { name: true, unit: true } } },
  },
};

describe('PrismaReceptionRepository', () => {
  const prisma = {
    reception: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    photo: {
      findMany: jest.fn(),
    },
  };

  const repository = new PrismaReceptionRepository(prisma as never);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.photo.findMany.mockResolvedValue([]);
  });

  it('persists the reception header and its items as pending, without a validated quantity', async () => {
    const data: CreateReceptionData = {
      clientId: 'client-1',
      date: new Date('2026-04-01T00:00:00.000Z'),
      status: 'PENDIENTE_VALIDACION',
      items: [
        { inputId: 'input-1', quantity: 10, unit: 'L' },
        { inputId: 'input-2', quantity: 4, unit: 'kg' },
      ],
    };
    prisma.reception.create.mockResolvedValue(persistedReception);

    await expect(repository.create(data)).resolves.toEqual(expectedRecord);

    expect(prisma.reception.create).toHaveBeenCalledWith({
      data: {
        clientId: 'client-1',
        date: new Date('2026-04-01T00:00:00.000Z'),
        status: 'PENDIENTE_VALIDACION',
        items: {
          create: [
            { inputId: 'input-1', quantity: 10, unit: 'L' },
            { inputId: 'input-2', quantity: 4, unit: 'kg' },
          ],
        },
      },
      include: expectedInclude,
    });
  });

  it('scopes the reception read directly by client id', async () => {
    prisma.reception.findFirst.mockResolvedValue(persistedReception);

    await expect(
      repository.findByIdForClient('reception-1', 'client-1'),
    ).resolves.toEqual(expectedRecord);

    expect(prisma.reception.findFirst).toHaveBeenCalledWith({
      where: { id: 'reception-1', clientId: 'client-1' },
      include: expectedInclude,
    });
  });

  it('returns null when the reception belongs to another client', async () => {
    prisma.reception.findFirst.mockResolvedValue(null);

    await expect(
      repository.findByIdForClient('reception-1', 'client-2'),
    ).resolves.toBeNull();
  });

  it('enriches a single reception with its photos mapped to URL and order', async () => {
    prisma.reception.findFirst.mockResolvedValue(persistedReception);
    prisma.photo.findMany.mockResolvedValue([
      {
        id: 'photo-1',
        entityType: 'RECEPCION',
        entityId: 'reception-1',
        localPath: '/uploads/receptions/a.png',
        orderIndex: 0,
        createdAt: new Date('2026-04-01T11:00:00.000Z'),
      },
      {
        id: 'photo-2',
        entityType: 'RECEPCION',
        entityId: 'reception-1',
        localPath: '/uploads/receptions/b.png',
        orderIndex: 1,
        createdAt: new Date('2026-04-01T11:05:00.000Z'),
      },
    ]);

    await expect(
      repository.findByIdForClient('reception-1', 'client-1'),
    ).resolves.toEqual({
      ...expectedRecord,
      photos: [
        {
          id: 'photo-1',
          url: '/receptions/reception-1/photos/photo-1/file',
          orderIndex: 0,
        },
        {
          id: 'photo-2',
          url: '/receptions/reception-1/photos/photo-2/file',
          orderIndex: 1,
        },
      ],
    });

    expect(prisma.photo.findMany).toHaveBeenCalledWith({
      where: {
        entityType: 'RECEPCION',
        entityId: { in: ['reception-1'] },
      },
      orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  });

  it('lists the receptions of a client with a deterministic order', async () => {
    prisma.reception.findMany.mockResolvedValue([persistedReception]);

    await expect(repository.findAllByClient('client-1')).resolves.toEqual([
      expectedRecord,
    ]);

    expect(prisma.reception.findMany).toHaveBeenCalledWith({
      where: { clientId: 'client-1' },
      include: expectedInclude,
      orderBy: [{ date: 'desc' }, { id: 'asc' }],
    });
  });

  it('returns an empty list when the client owns no reception', async () => {
    prisma.reception.findMany.mockResolvedValue([]);

    await expect(repository.findAllByClient('client-2')).resolves.toEqual([]);
  });

  it('lists every reception of the tenant through the client relation', async () => {
    prisma.reception.findMany.mockResolvedValue([persistedReception]);

    await expect(repository.findAllByTenant('tenant-1')).resolves.toEqual([
      expectedRecord,
    ]);

    expect(prisma.reception.findMany).toHaveBeenCalledWith({
      where: { client: { tenantId: 'tenant-1' } },
      include: expectedInclude,
      orderBy: [{ date: 'desc' }, { id: 'asc' }],
    });
  });

  it('reads a single reception scoped to the tenant through the client relation', async () => {
    prisma.reception.findFirst.mockResolvedValue(persistedReception);

    await expect(
      repository.findByIdForTenant('reception-1', 'tenant-1'),
    ).resolves.toEqual(expectedRecord);

    expect(prisma.reception.findFirst).toHaveBeenCalledWith({
      where: { id: 'reception-1', client: { tenantId: 'tenant-1' } },
      include: expectedInclude,
    });
  });

  it('returns null when the reception is outside the tenant', async () => {
    prisma.reception.findFirst.mockResolvedValue(null);

    await expect(
      repository.findByIdForTenant('reception-1', 'tenant-2'),
    ).resolves.toBeNull();
  });

  describe('idempotent create on a client-generated id', () => {
    const clientGeneratedId = '0b5e0f3a-6c1d-4f7e-9a2b-3c4d5e6f7a8b';
    const replayedReception = { ...persistedReception, id: clientGeneratedId };
    const replayedRecord: ReceptionRecord = {
      ...expectedRecord,
      id: clientGeneratedId,
    };
    const dataWithId: CreateReceptionData = {
      id: clientGeneratedId,
      tenantId: 'tenant-1',
      clientId: 'client-1',
      date: new Date('2026-04-01T00:00:00.000Z'),
      status: 'PENDIENTE_VALIDACION',
      items: [
        { inputId: 'input-1', quantity: 10, unit: 'L' },
        { inputId: 'input-2', quantity: 4, unit: 'kg' },
      ],
    };

    function duplicateIdError() {
      return new PrismaClientKnownRequestError(
        'Unique constraint failed on the id',
        { code: 'P2002', clientVersion: '7.8.0' },
      );
    }

    it('creates the reception with the id generated on the device', async () => {
      prisma.reception.create.mockResolvedValue(replayedReception);

      await expect(repository.create(dataWithId)).resolves.toEqual(
        replayedRecord,
      );

      expect(prisma.reception.create).toHaveBeenCalledWith({
        data: {
          id: clientGeneratedId,
          clientId: 'client-1',
          date: new Date('2026-04-01T00:00:00.000Z'),
          status: 'PENDIENTE_VALIDACION',
          items: {
            create: [
              { inputId: 'input-1', quantity: 10, unit: 'L' },
              { inputId: 'input-2', quantity: 4, unit: 'kg' },
            ],
          },
        },
        include: expectedInclude,
      });
    });

    it('returns the stored reception when a retry hits the same id inside the caller tenant', async () => {
      prisma.reception.create.mockRejectedValue(duplicateIdError());
      prisma.reception.findFirst.mockResolvedValue(replayedReception);

      await expect(repository.create(dataWithId)).resolves.toEqual(
        replayedRecord,
      );

      expect(prisma.reception.create).toHaveBeenCalledTimes(1);
      expect(prisma.reception.findFirst).toHaveBeenCalledWith({
        where: { id: clientGeneratedId, client: { tenantId: 'tenant-1' } },
        include: expectedInclude,
      });
    });

    it('rethrows the duplicate when the id belongs to another tenant', async () => {
      const duplicate = duplicateIdError();
      prisma.reception.create.mockRejectedValue(duplicate);
      prisma.reception.findFirst.mockResolvedValue(null);

      await expect(
        repository.create({ ...dataWithId, tenantId: 'tenant-2' }),
      ).rejects.toBe(duplicate);

      expect(prisma.reception.findFirst).toHaveBeenCalledWith({
        where: { id: clientGeneratedId, client: { tenantId: 'tenant-2' } },
        include: expectedInclude,
      });
    });

    it('rethrows the duplicate when the id belongs to another client of the tenant', async () => {
      const duplicate = duplicateIdError();
      prisma.reception.create.mockRejectedValue(duplicate);
      prisma.reception.findFirst.mockResolvedValue({
        ...replayedReception,
        clientId: 'client-2',
      });

      await expect(repository.create(dataWithId)).rejects.toBe(duplicate);
    });

    it('rethrows the duplicate without a lookup when no caller tenant is given', async () => {
      const duplicate = duplicateIdError();
      prisma.reception.create.mockRejectedValue(duplicate);

      await expect(
        repository.create({ ...dataWithId, tenantId: undefined }),
      ).rejects.toBe(duplicate);

      expect(prisma.reception.findFirst).not.toHaveBeenCalled();
    });

    it('rethrows a duplicate without a lookup when the server generates the id', async () => {
      const duplicate = duplicateIdError();
      prisma.reception.create.mockRejectedValue(duplicate);

      await expect(
        repository.create({ ...dataWithId, id: undefined }),
      ).rejects.toBe(duplicate);

      expect(prisma.reception.findFirst).not.toHaveBeenCalled();
    });

    it('rethrows other Prisma errors unchanged', async () => {
      const other = new PrismaClientKnownRequestError('Table does not exist', {
        code: 'P2021',
        clientVersion: '7.8.0',
      });
      prisma.reception.create.mockRejectedValue(other);

      await expect(repository.create(dataWithId)).rejects.toBe(other);

      expect(prisma.reception.findFirst).not.toHaveBeenCalled();
    });
  });
});
