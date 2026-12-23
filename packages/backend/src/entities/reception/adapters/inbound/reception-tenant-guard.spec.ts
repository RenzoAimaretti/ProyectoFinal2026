import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { CreateReceptionUseCase } from '../../application/use-cases/create-reception.use-case';
import { InvalidRelationError } from '../../domain/errors';
import { ReceptionController } from './reception.controller';

const pending = (over: Record<string, unknown> = {}) => ({
  id: 'reception-1',
  clientId: 'client-1',
  status: 'PENDIENTE_VALIDACION',
  items: [{ inputId: 'input-1', quantity: 10 }],
  ...over,
});
const body = {
  clientId: 'client-1',
  date: '2026-04-01T00:00:00.000Z',
  items: [{ inputId: 'input-1', quantity: 10 }],
};

function build(
  clientTenant: string | null,
  ownClientId: string | null = 'client-1',
) {
  const repository = {
    create: jest.fn().mockResolvedValue(pending()),
    findByIdForClient: jest.fn(),
    findAllByClient: jest.fn(),
    findAllByTenant: jest.fn(),
    findByIdForTenant: jest.fn(),
  };
  const clientReader = {
    findById: jest
      .fn()
      .mockResolvedValue(
        clientTenant === null
          ? null
          : { id: 'client-1', tenantId: clientTenant },
      ),
  };
  const inputReader = {
    findExistingForTenant: jest
      .fn()
      .mockResolvedValue([{ id: 'input-1', unit: 'L' }]),
  };
  const validate = {
    execute: jest.fn().mockResolvedValue(pending({ status: 'VALIDADA' })),
  };
  const clientUserReader = {
    findClientIdByUserId: jest.fn().mockResolvedValue(ownClientId),
  };
  const useCase = new CreateReceptionUseCase(
    repository as never,
    clientReader as never,
    inputReader as never,
  );
  const controller = new ReceptionController(
    useCase,
    {} as never,
    {} as never,
    {} as never,
    validate as never,
    {} as never,
    clientUserReader as never,
  );
  return {
    controller,
    useCase,
    repository,
    clientReader,
    inputReader,
    validate,
    clientUserReader,
  };
}
const user = (role: string, tenantId: unknown = 'tenant-1') =>
  ({ user: { id: 'u-1', role, tenantId, firmaId: 'company-1' } }) as never;

describe('POST /receptions tenant guard (H58)', () => {
  it.each(['ADMIN', 'SUPERVISOR', 'OPERARIO'])(
    '%s creates for a client of its own tenant, stamped with the tenant',
    async (role) => {
      const t = build('tenant-1');
      await expect(
        t.controller.create(user(role), body as never),
      ).resolves.toBeDefined();
      expect(t.repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ tenantId: 'tenant-1', clientId: 'client-1' }),
      );
      expect(t.validate.execute).toHaveBeenCalledTimes(
        role === 'ADMIN' ? 1 : 0,
      );
    },
  );

  it.each(['ADMIN', 'SUPERVISOR', 'OPERARIO'])(
    '%s cannot create for a client of another tenant (400, nothing written or validated)',
    async (role) => {
      const t = build('tenant-2');
      const attempt = t.controller.create(user(role), body as never);
      await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      await expect(attempt).rejects.toThrow(
        'No se encontró el cliente client-1',
      );
      expect(t.repository.create).not.toHaveBeenCalled();
      expect(t.validate.execute).not.toHaveBeenCalled();
    },
  );

  it('PRODUCTOR creates for its own linked client, resolved in its tenant; body clientId ignored', async () => {
    const t = build('tenant-1', 'client-1');
    await t.controller.create(user('PRODUCTOR'), {
      ...body,
      clientId: 'foreign-client',
    } as never);
    expect(t.clientUserReader.findClientIdByUserId).toHaveBeenCalledWith({
      userId: 'u-1',
      tenantId: 'tenant-1',
    });
    expect(t.clientReader.findById).toHaveBeenCalledWith('client-1');
    expect(t.repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'tenant-1', clientId: 'client-1' }),
    );
  });

  it.each([undefined, null, ''])(
    'fails closed when the caller tenant is %p',
    async (tenantId) => {
      const t = build('tenant-1');
      // Built inline: user()'s default would turn undefined into 'tenant-1'.
      await expect(
        t.controller.create(
          {
            user: {
              id: 'u-1',
              role: 'OPERARIO',
              tenantId,
              firmaId: 'company-1',
            },
          } as never,
          body as never,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(t.repository.create).not.toHaveBeenCalled();
    },
  );

  it('a foreign client and a missing client give the same error text (no disclosure)', async () => {
    const foreign = build('tenant-2').useCase.execute(
      'client-1',
      body as never,
      'tenant-1',
    );
    const missing = build(null).useCase.execute(
      'client-1',
      body as never,
      'tenant-1',
    );
    const [a, b] = await Promise.allSettled([foreign, missing]);
    expect(a.status).toBe('rejected');
    expect(b.status).toBe('rejected');
    const ra = (a as PromiseRejectedResult).reason,
      rb = (b as PromiseRejectedResult).reason;
    expect(ra).toBeInstanceOf(InvalidRelationError);
    expect(rb).toBeInstanceOf(InvalidRelationError);
    expect(ra.message).toBe(rb.message);
  });

  it('a replay (client-generated id) of a foreign client never reaches the repository', async () => {
    const t = build('tenant-2');
    await expect(
      t.useCase.execute(
        'client-1',
        { ...body, id: '0b9d2f4e-8a1c-4d6b-9f3e-2a7c5e1b8d40' } as never,
        'tenant-1',
      ),
    ).rejects.toBeInstanceOf(InvalidRelationError);
    expect(t.repository.create).not.toHaveBeenCalled();
    expect(t.repository.findByIdForTenant).not.toHaveBeenCalled();
  });
});
