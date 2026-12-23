import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../auth/guards/roles.guard';
import { ROLES_KEY } from '../../../../auth/decorators/roles.decorator';
import { MachineActivityRecord } from '../../application/machine-activity.types';
import { FindAllMachineActivitiesUseCase } from '../../application/use-cases/find-all-machine-activities.use-case';
import { FindMachineActivityUseCase } from '../../application/use-cases/find-machine-activity.use-case';
import { RegisterMachineActivityUseCase } from '../../application/use-cases/register-machine-activity.use-case';
import {
  EntityNotFoundError,
  InvalidRelationError,
  ReceiptAlreadyAttachedError,
} from '../../domain/errors';
import { MachineActivityController } from './machine-activity.controller';
import { AttachFuelReceiptUseCase } from '../../application/use-cases/attach-fuel-receipt.use-case';
import { ReadFuelReceiptUseCase } from '../../application/use-cases/read-fuel-receipt.use-case';

const mockActivity: MachineActivityRecord = {
  id: 'activity-1',
  machineId: 'machine-1',
  companyId: 'company-1',
  type: 'COMBUSTIBLE',
  date: new Date('2026-03-09T00:00:00.000Z'),
  liters: 120,
  receipt: 'A-0001',
  cost: null,
  spareParts: null,
  usageHours: null,
  hectares: null,
  observations: null,
  createdAt: new Date('2026-03-09T10:00:00.000Z'),
  updatedAt: new Date('2026-03-09T10:00:00.000Z'),
};

const req = { user: { firmaId: 'company-1', role: 'ADMIN' } };

describe('MachineActivityController', () => {
  let controller: MachineActivityController;
  let findAllMachineActivities: jest.Mocked<FindAllMachineActivitiesUseCase>;
  let findMachineActivity: jest.Mocked<FindMachineActivityUseCase>;
  let registerMachineActivity: jest.Mocked<RegisterMachineActivityUseCase>;
  let attachFuelReceipt: jest.Mocked<AttachFuelReceiptUseCase>;
  let readFuelReceipt: jest.Mocked<ReadFuelReceiptUseCase>;

  beforeEach(() => {
    findAllMachineActivities = {
      execute: jest.fn(),
    } as unknown as jest.Mocked<FindAllMachineActivitiesUseCase>;
    findMachineActivity = {
      execute: jest.fn(),
    } as unknown as jest.Mocked<FindMachineActivityUseCase>;
    registerMachineActivity = {
      execute: jest.fn(),
    } as unknown as jest.Mocked<RegisterMachineActivityUseCase>;

    attachFuelReceipt = { execute: jest.fn() } as unknown as jest.Mocked<AttachFuelReceiptUseCase>;
    readFuelReceipt = { execute: jest.fn() } as unknown as jest.Mocked<ReadFuelReceiptUseCase>;
    controller = new MachineActivityController(
      findAllMachineActivities,
      findMachineActivity,
      registerMachineActivity,
      attachFuelReceipt,
      readFuelReceipt,
    );
  });

  it('protects every route with JwtAuthGuard', () => {
    for (const method of ['findAll', 'findOne', 'create', 'attachReceipt', 'downloadReceipt'] as const) {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        MachineActivityController.prototype[method],
      ) as Array<new (...args: never[]) => unknown> | undefined;

      expect(guards).toContain(JwtAuthGuard);
    }
  });

  it('restricts reads to ADMIN, SUPERVISOR and OPERARIO so PRODUCTOR gets 403', () => {
    for (const method of ['findAll', 'findOne'] as const) {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        MachineActivityController.prototype[method],
      ) as Array<new (...args: never[]) => unknown> | undefined;
      expect(guards).toContain(RolesGuard);

      const roles = Reflect.getMetadata(
        ROLES_KEY,
        MachineActivityController.prototype[method],
      ) as string[] | undefined;
      expect(roles).toEqual(['ADMIN', 'SUPERVISOR', 'OPERARIO']);
      expect(roles).not.toContain('PRODUCTOR');
    }
  });

  it('scopes reads and writes to the caller firm from firmaId', async () => {
    findAllMachineActivities.execute.mockResolvedValue([mockActivity]);
    findMachineActivity.execute.mockResolvedValue(mockActivity);
    registerMachineActivity.execute.mockResolvedValue(mockActivity);

    const body = {
      machineId: 'machine-1',
      type: 'COMBUSTIBLE' as const,
      date: '2026-03-09T00:00:00.000Z',
      liters: 120,
    };

    await expect(controller.findAll(req as never)).resolves.toEqual([
      mockActivity,
    ]);
    await expect(controller.findOne('activity-1', req as never)).resolves.toEqual(
      mockActivity,
    );
    await expect(controller.create(req as never, body)).resolves.toEqual(
      mockActivity,
    );

    expect(findAllMachineActivities.execute).toHaveBeenCalledWith('company-1');
    expect(findMachineActivity.execute).toHaveBeenCalledWith(
      'activity-1',
      'company-1',
    );
    expect(registerMachineActivity.execute).toHaveBeenCalledWith(
      'company-1',
      body,
    );
  });

  it('lets OPERARIO register fuel only and rejects maintenance without writing', async () => {
    const roles = Reflect.getMetadata(
      ROLES_KEY,
      MachineActivityController.prototype.create,
    ) as string[];
    expect(roles).toContain('OPERARIO');

    const operator = { user: { firmaId: 'company-1', role: 'OPERARIO' } };
    registerMachineActivity.execute.mockResolvedValue(mockActivity);
    await expect(controller.create(operator as never, {
      machineId: 'machine-1', type: 'COMBUSTIBLE',
      date: '2026-03-09T00:00:00.000Z', liters: 5,
    })).resolves.toEqual(mockActivity);
    expect(registerMachineActivity.execute).toHaveBeenCalledTimes(1);

    await expect(controller.create(operator as never, {
      machineId: 'machine-1', type: 'MANTENIMIENTO',
      date: '2026-03-09T00:00:00.000Z', cost: 50,
    })).rejects.toThrow(
      new ForbiddenException('Un operario solo puede cargar combustible'),
    );
    expect(registerMachineActivity.execute).toHaveBeenCalledTimes(1);
  });

  it('scopes receipt upload and download to the authenticated firm', async () => {
    const req = { user: { firmaId: 'company-1', role: 'OPERARIO' } };
    attachFuelReceipt.execute.mockResolvedValue(undefined);
    readFuelReceipt.execute.mockResolvedValue({ mimeType: 'application/pdf', bytes: Buffer.from('%PDF-1.4') });
    const response = { setHeader: jest.fn() };

    await expect(controller.attachReceipt('activity-1', req as never, { dataUrl: 'data:application/pdf;base64,AA==' })).resolves.toEqual({ attached: true });
    await controller.downloadReceipt('activity-1', req as never, response as never);
    expect(attachFuelReceipt.execute).toHaveBeenCalledWith('activity-1', 'company-1', 'data:application/pdf;base64,AA==');
    expect(readFuelReceipt.execute).toHaveBeenCalledWith('activity-1', 'company-1');
    expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    expect(response.setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
  });

  it('maps domain errors to HTTP exceptions', async () => {
    findMachineActivity.execute.mockRejectedValue(
      new EntityNotFoundError('Machine activity with id activity-9 not found'),
    );
    await expect(controller.findOne('activity-9', req as never)).rejects.toThrow(
      NotFoundException,
    );

    attachFuelReceipt.execute.mockRejectedValue(new ReceiptAlreadyAttachedError());
    await expect(controller.attachReceipt('activity-1', req as never, { dataUrl: 'x' })).rejects.toThrow(ConflictException);

    registerMachineActivity.execute.mockRejectedValue(
      new InvalidRelationError('Machine with id machine-9 not found'),
    );
    await expect(
      controller.create(req as never, {
        machineId: 'machine-9',
        type: 'COMBUSTIBLE',
        date: '2026-03-09T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('forwards the client-generated id to the use case', async () => {
    const clientGeneratedId = '0b5e0f3a-6c1d-4f7e-9a2b-3c4d5e6f7a8b';
    registerMachineActivity.execute.mockResolvedValue({
      ...mockActivity,
      id: clientGeneratedId,
    });
    const body = {
      id: clientGeneratedId,
      machineId: 'machine-1',
      type: 'COMBUSTIBLE' as const,
      date: '2026-03-09T00:00:00.000Z',
      liters: 120,
    };

    await expect(controller.create(req as never, body)).resolves.toEqual({
      ...mockActivity,
      id: clientGeneratedId,
    });

    expect(registerMachineActivity.execute).toHaveBeenCalledWith(
      'company-1',
      body,
    );
  });

  it('answers 400 for a client-generated id that is not a uuid, without creating', async () => {
    const repository = {
      create: jest.fn(),
      findByIdForCompany: jest.fn(),
      findAllByCompany: jest.fn(),
      attachReceiptIfAbsent: jest.fn(),
      findReceiptForCompany: jest.fn(),
    };
    const machineReader = { findByIdForCompany: jest.fn() };
    const realController = new MachineActivityController(
      findAllMachineActivities,
      findMachineActivity,
      new RegisterMachineActivityUseCase(repository, machineReader, {
        now: () => new Date('2026-03-10T12:00:00.000Z'),
      }),
      attachFuelReceipt,
      readFuelReceipt,
    );

    const attempt = realController.create(req as never, {
      id: 'not-a-uuid',
      machineId: 'machine-1',
      type: 'COMBUSTIBLE',
      date: '2026-03-09T00:00:00.000Z',
      liters: 120,
    });

    await expect(attempt).rejects.toThrow(BadRequestException);
    await expect(attempt).rejects.toThrow('El campo id debe ser un UUID válido');
    expect(machineReader.findByIdForCompany).not.toHaveBeenCalled();
    expect(repository.create).not.toHaveBeenCalled();
  });
});
