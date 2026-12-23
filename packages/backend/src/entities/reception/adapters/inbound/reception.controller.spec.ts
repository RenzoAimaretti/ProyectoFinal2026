import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../auth/guards/roles.guard';
import { ROLES_KEY } from '../../../../auth/decorators/roles.decorator';
import {
  ReceptionItemValidation,
  ReceptionRecord,
} from '../../application/reception.types';
import { CreateReceptionUseCase } from '../../application/use-cases/create-reception.use-case';
import { FindReceptionByTenantUseCase } from '../../application/use-cases/find-reception-by-tenant.use-case';
import { FindReceptionsByClientUseCase } from '../../application/use-cases/find-receptions-by-client.use-case';
import { FindReceptionsByTenantUseCase } from '../../application/use-cases/find-receptions-by-tenant.use-case';
import { RejectReceptionUseCase } from '../../application/use-cases/reject-reception.use-case';
import { ValidateReceptionUseCase } from '../../application/use-cases/validate-reception.use-case';
import {
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
  InvalidStateTransitionError,
} from '../../domain/errors';
import { ReceptionController } from './reception.controller';

const mockUser = {
  id: 'admin-1',
  role: 'ADMIN',
  tenantId: 'tenant-1',
  firmaId: 'company-1',
};

const mockReception: ReceptionRecord = {
  id: 'reception-1',
  clientId: 'client-1',
  date: new Date('2026-04-01T00:00:00.000Z'),
  status: 'PENDIENTE_VALIDACION',
  rejectionReason: null,
  validatedBy: null,
  validatedAt: null,
  createdAt: new Date('2026-04-01T10:00:00.000Z'),
  updatedAt: new Date('2026-04-01T10:00:00.000Z'),
  clientName: 'Estancia La Esperanza',
  items: [
    {
      id: 'item-1',
      receptionId: 'reception-1',
      inputId: 'input-1',
      quantity: 10,
      validatedQuantity: null,
      quantityVariance: null,
      inputName: 'Glifosato',
      unit: 'L',
    },
  ],
};

const agreedItems: ReceptionItemValidation[] = [
  { inputId: 'input-1', validatedQuantity: 8 },
];

describe('ReceptionController', () => {
  let controller: ReceptionController;
  let createReception: jest.Mocked<CreateReceptionUseCase>;
  let findByTenant: jest.Mocked<FindReceptionsByTenantUseCase>;
  let findByClient: jest.Mocked<FindReceptionsByClientUseCase>;
  let findOneByTenant: jest.Mocked<FindReceptionByTenantUseCase>;
  let validateReception: jest.Mocked<ValidateReceptionUseCase>;
  let rejectReception: jest.Mocked<RejectReceptionUseCase>;
  let clientUserReader: { findClientIdByUserId: jest.Mock };

  beforeEach(() => {
    createReception = { execute: jest.fn() } as unknown as jest.Mocked<CreateReceptionUseCase>;
    findByTenant = { execute: jest.fn() } as unknown as jest.Mocked<FindReceptionsByTenantUseCase>;
    findByClient = { execute: jest.fn() } as unknown as jest.Mocked<FindReceptionsByClientUseCase>;
    findOneByTenant = { execute: jest.fn() } as unknown as jest.Mocked<FindReceptionByTenantUseCase>;
    validateReception = { execute: jest.fn() } as unknown as jest.Mocked<ValidateReceptionUseCase>;
    rejectReception = { execute: jest.fn() } as unknown as jest.Mocked<RejectReceptionUseCase>;
    clientUserReader = { findClientIdByUserId: jest.fn() };

    controller = new ReceptionController(
      createReception,
      findByTenant,
      findByClient,
      findOneByTenant,
      validateReception,
      rejectReception,
      clientUserReader as never,
    );
  });

  it('protects every route with JwtAuthGuard and RolesGuard', () => {
    const methods = ['findAll', 'findOne', 'create', 'validate', 'reject'] as const;

    for (const method of methods) {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        ReceptionController.prototype[method],
      ) as Array<new (...args: never[]) => unknown> | undefined;

      expect(guards).toContain(JwtAuthGuard);
      expect(guards).toContain(RolesGuard);
    }
  });

  it('excludes INGENIERO from listing and creating receptions', () => {
    for (const method of ['findAll', 'create'] as const) {
      const roles = Reflect.getMetadata(
        ROLES_KEY,
        ReceptionController.prototype[method],
      ) as string[] | undefined;

      expect(roles).toEqual(['ADMIN', 'SUPERVISOR', 'OPERARIO', 'PRODUCTOR']);
      expect(roles).not.toContain('INGENIERO');
    }
  });

  describe('GET /receptions', () => {
    it('lists the receptions of the tenant from req.user.tenantId', async () => {
      findByTenant.execute.mockResolvedValue([mockReception]);

      await expect(
        controller.findAll({ user: mockUser } as never),
      ).resolves.toEqual([mockReception]);

      expect(findByTenant.execute).toHaveBeenCalledWith('tenant-1');
      expect(findByClient.execute).not.toHaveBeenCalled();
    });

    it('scopes a productor list to their own client', async () => {
      clientUserReader.findClientIdByUserId.mockResolvedValue('client-own');
      findByClient.execute.mockResolvedValue([mockReception]);

      await expect(
        controller.findAll({
          user: { ...mockUser, role: 'PRODUCTOR' },
        } as never),
      ).resolves.toEqual([mockReception]);

      expect(clientUserReader.findClientIdByUserId).toHaveBeenCalledWith({
        userId: 'admin-1', tenantId: 'tenant-1',
      });
      expect(findByClient.execute).toHaveBeenCalledWith('client-own');
      expect(findByTenant.execute).not.toHaveBeenCalled();
    });

    it('translates InvalidInputError to 400', async () => {
      findByTenant.execute.mockRejectedValue(new InvalidInputError('tenantId is required'));

      await expect(
        controller.findAll({ user: mockUser } as never),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('GET /receptions/:id', () => {
    it('reads the reception scoped to the caller tenant', async () => {
      findOneByTenant.execute.mockResolvedValue(mockReception);

      await expect(
        controller.findOne('reception-1', { user: mockUser } as never),
      ).resolves.toEqual(mockReception);

      expect(findOneByTenant.execute).toHaveBeenCalledWith(
        'reception-1',
        'tenant-1',
      );
    });

    it('translates EntityNotFoundError to 404', async () => {
      findOneByTenant.execute.mockRejectedValue(
        new EntityNotFoundError('Reception with id reception-9 not found'),
      );

      await expect(
        controller.findOne('reception-9', { user: mockUser } as never),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('POST /receptions', () => {
    it('auto-validates the reception when the admin registers it', async () => {
      createReception.execute.mockResolvedValue(mockReception);
      validateReception.execute.mockResolvedValue({
        ...mockReception,
        status: 'VALIDADA',
      });

      await expect(
        controller.create({ user: mockUser } as never, {
          clientId: 'client-1',
          date: '2026-04-01T00:00:00.000Z',
          items: [{ inputId: 'input-1', quantity: 10 }],
        }),
      ).resolves.toEqual({ ...mockReception, status: 'VALIDADA' });

      expect(createReception.execute).toHaveBeenCalledWith(
        'client-1',
        {
          date: '2026-04-01T00:00:00.000Z',
          items: [{ inputId: 'input-1', quantity: 10 }],
        },
        'tenant-1',
      );
      expect(validateReception.execute).toHaveBeenCalledWith(
        'client-1',
        'reception-1',
        'admin-1',
        [{ inputId: 'input-1', validatedQuantity: 10 }],
      );
    });

    it('keeps the reception pending when a non-admin registers it', async () => {
      createReception.execute.mockResolvedValue(mockReception);

      await expect(
        controller.create(
          { user: { ...mockUser, role: 'OPERARIO' } } as never,
          {
            clientId: 'client-1',
            date: '2026-04-01T00:00:00.000Z',
            items: [{ inputId: 'input-1', quantity: 10 }],
          },
        ),
      ).resolves.toEqual(mockReception);

      expect(validateReception.execute).not.toHaveBeenCalled();
    });

    it('forces a productor to create against their own client', async () => {
      clientUserReader.findClientIdByUserId.mockResolvedValue('client-own');
      createReception.execute.mockResolvedValue(mockReception);

      await expect(
        controller.create(
          { user: { ...mockUser, role: 'PRODUCTOR' } } as never,
          {
            clientId: 'client-other',
            date: '2026-04-01T00:00:00.000Z',
            items: [{ inputId: 'input-1', quantity: 10 }],
          },
        ),
      ).resolves.toEqual(mockReception);

      expect(createReception.execute).toHaveBeenCalledWith(
        'client-own',
        {
          date: '2026-04-01T00:00:00.000Z',
          items: [{ inputId: 'input-1', quantity: 10 }],
        },
        'tenant-1',
      );
    });

    it('surfaces the validation error after the admin creation', async () => {
      createReception.execute.mockResolvedValue(mockReception);
      validateReception.execute.mockRejectedValue(
        new InvalidStateTransitionError('already decided'),
      );

      await expect(
        controller.create({ user: mockUser } as never, {
          clientId: 'client-1',
          date: '2026-04-01T00:00:00.000Z',
          items: [{ inputId: 'input-1', quantity: 10 }],
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('forwards the client-generated id and the caller tenant to the use case', async () => {
      const clientGeneratedId = '0b5e0f3a-6c1d-4f7e-9a2b-3c4d5e6f7a8b';
      createReception.execute.mockResolvedValue({
        ...mockReception,
        id: clientGeneratedId,
      });

      await expect(
        controller.create(
          { user: { ...mockUser, role: 'OPERARIO' } } as never,
          {
            id: clientGeneratedId,
            clientId: 'client-1',
            date: '2026-04-01T00:00:00.000Z',
            items: [{ inputId: 'input-1', quantity: 10 }],
          },
        ),
      ).resolves.toEqual({ ...mockReception, id: clientGeneratedId });

      expect(createReception.execute).toHaveBeenCalledWith(
        'client-1',
        {
          id: clientGeneratedId,
          date: '2026-04-01T00:00:00.000Z',
          items: [{ inputId: 'input-1', quantity: 10 }],
        },
        'tenant-1',
      );
    });

    it('returns an admin retry of an already validated reception without validating it again', async () => {
      const validated: ReceptionRecord = {
        ...mockReception,
        status: 'VALIDADA',
        validatedBy: 'admin-1',
        validatedAt: new Date('2026-04-01T10:05:00.000Z'),
      };
      createReception.execute.mockResolvedValue(validated);

      await expect(
        controller.create({ user: mockUser } as never, {
          id: '0b5e0f3a-6c1d-4f7e-9a2b-3c4d5e6f7a8b',
          clientId: 'client-1',
          date: '2026-04-01T00:00:00.000Z',
          items: [{ inputId: 'input-1', quantity: 10 }],
        }),
      ).resolves.toEqual(validated);

      expect(validateReception.execute).not.toHaveBeenCalled();
    });

    it('answers 400 for a client-generated id that is not a uuid, without creating', async () => {
      const repository = {
        create: jest.fn(),
        findByIdForClient: jest.fn(),
        findAllByClient: jest.fn(),
        findAllByTenant: jest.fn(),
        findByIdForTenant: jest.fn(),
      };
      const clientReader = { findById: jest.fn() };
      const realController = new ReceptionController(
        new CreateReceptionUseCase(repository, clientReader, {
          findExistingForTenant: jest.fn(),
        }),
        findByTenant,
        findByClient,
        findOneByTenant,
        validateReception,
        rejectReception,
        clientUserReader as never,
      );

      const attempt = realController.create(
        { user: { ...mockUser, role: 'OPERARIO' } } as never,
        {
          id: 'not-a-uuid',
          clientId: 'client-1',
          date: '2026-04-01T00:00:00.000Z',
          items: [{ inputId: 'input-1', quantity: 10 }],
        },
      );

      await expect(attempt).rejects.toThrow(BadRequestException);
      await expect(attempt).rejects.toThrow('El campo id debe ser un UUID válido');
      expect(clientReader.findById).not.toHaveBeenCalled();
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('answers 400 for a client of another tenant, without creating (H58)', async () => {
      const repository = {
        create: jest.fn(),
        findByIdForClient: jest.fn(),
        findAllByClient: jest.fn(),
        findAllByTenant: jest.fn(),
        findByIdForTenant: jest.fn(),
      };
      const clientReader = {
        findById: jest
          .fn()
          .mockResolvedValue({ id: 'client-9', tenantId: 'tenant-2' }),
      };
      const inputReader = { findExistingForTenant: jest.fn() };
      const realController = new ReceptionController(
        new CreateReceptionUseCase(repository, clientReader, inputReader),
        findByTenant,
        findByClient,
        findOneByTenant,
        validateReception,
        rejectReception,
        clientUserReader as never,
      );

      const attempt = realController.create(
        { user: { ...mockUser, role: 'OPERARIO' } } as never,
        {
          clientId: 'client-9',
          date: '2026-04-01T00:00:00.000Z',
          items: [{ inputId: 'input-1', quantity: 10 }],
        },
      );

      await expect(attempt).rejects.toThrow(BadRequestException);
      await expect(attempt).rejects.toThrow('No se encontró el cliente client-9');
      expect(inputReader.findExistingForTenant).not.toHaveBeenCalled();
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('translates InvalidRelationError to 400', async () => {
      createReception.execute.mockRejectedValue(
        new InvalidRelationError('No se encontró el cliente client-9'),
      );

      await expect(
        controller.create({ user: mockUser } as never, {
          clientId: 'client-9',
          date: '2026-04-01T00:00:00.000Z',
          items: [{ inputId: 'input-1', quantity: 10 }],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('POST /receptions/:id/validate', () => {
    it('resolves the client scope from the tenant-scoped read and validates', async () => {
      findOneByTenant.execute.mockResolvedValue(mockReception);
      validateReception.execute.mockResolvedValue({
        ...mockReception,
        status: 'VALIDADA',
      });

      await expect(
        controller.validate('reception-1', { user: mockUser } as never, {
          items: agreedItems,
        }),
      ).resolves.toEqual({ ...mockReception, status: 'VALIDADA' });

      expect(findOneByTenant.execute).toHaveBeenCalledWith(
        'reception-1',
        'tenant-1',
      );
      expect(validateReception.execute).toHaveBeenCalledWith(
        'client-1',
        'reception-1',
        'admin-1',
        agreedItems,
      );
    });

    it('does not decide when the reception is outside the tenant', async () => {
      findOneByTenant.execute.mockRejectedValue(
        new EntityNotFoundError('Reception with id reception-9 not found'),
      );

      await expect(
        controller.validate('reception-9', { user: mockUser } as never, {
          items: agreedItems,
        }),
      ).rejects.toThrow(NotFoundException);

      expect(validateReception.execute).not.toHaveBeenCalled();
    });

    it('translates InvalidStateTransitionError to 409', async () => {
      findOneByTenant.execute.mockResolvedValue(mockReception);
      validateReception.execute.mockRejectedValue(
        new InvalidStateTransitionError('already decided'),
      );

      await expect(
        controller.validate('reception-1', { user: mockUser } as never, {
          items: agreedItems,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('POST /receptions/:id/reject', () => {
    it('resolves the client scope from the tenant-scoped read and rejects', async () => {
      findOneByTenant.execute.mockResolvedValue(mockReception);
      rejectReception.execute.mockResolvedValue({
        ...mockReception,
        status: 'RECHAZADA',
        rejectionReason: 'cantidad distinta',
      });

      await expect(
        controller.reject('reception-1', { user: mockUser } as never, {
          reason: 'cantidad distinta',
        }),
      ).resolves.toEqual({
        ...mockReception,
        status: 'RECHAZADA',
        rejectionReason: 'cantidad distinta',
      });

      expect(rejectReception.execute).toHaveBeenCalledWith(
        'client-1',
        'reception-1',
        'cantidad distinta',
      );
    });

    it('passes an undefined reason when the body is empty so the use case rejects it', async () => {
      findOneByTenant.execute.mockResolvedValue(mockReception);
      rejectReception.execute.mockRejectedValue(
        new InvalidInputError('El motivo de rechazo es obligatorio'),
      );

      await expect(
        controller.reject('reception-1', { user: mockUser } as never, {}),
      ).rejects.toThrow(BadRequestException);

      expect(rejectReception.execute).toHaveBeenCalledWith(
        'client-1',
        'reception-1',
        undefined,
      );
    });
  });
});
