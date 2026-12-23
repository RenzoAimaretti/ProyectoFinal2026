import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DuplicateUsageIdError, EntityNotFoundError, InvalidInputError, InvalidRelationError } from '../../domain/errors';
import { CreateMachineUsageInput, MachineStatusValue, UpdateMachineUsageInput } from '../machine-usage.types';
import { CreateMachineUsageUseCase } from './create-machine-usage.use-case';
import { FindAllMachineUsagesUseCase } from './find-all-machine-usages.use-case';
import { FindMachineUsageUseCase } from './find-machine-usage.use-case';
import { UpdateMachineUsageUseCase } from './update-machine-usage.use-case';

const baseMachineUsage = {
  id: 'usage-1',
  taskId: 'task-1',
  machineId: 'machine-1',
  initialFuel: 12,
  finalFuel: 10,
  usageHours: 2,
  hectares: null,
  observations: 'ok',
  operatorId: null,
  workDate: null,
  createdAt: new Date('2026-01-11T00:00:00.000Z'),
};

function createPorts() {
  return {
    repository: {
      findAllByCompanyId: jest.fn(),
      findByIdForCompany: jest.fn(),
      create: jest.fn(),
      updateForCompany: jest.fn(),
    },
    machineReader: {
      findById: jest.fn(),
      findByIdForCompany: jest.fn(),
    },
    taskReader: {
      findByIdWithOperators: jest.fn(),
      findByIdWithOperatorsForCompany: jest.fn(),
    },
    userReader: {
      findById: jest.fn(),
      findByIdForCompany: jest.fn(),
    },
  };
}

describe('Machine usage use cases', () => {
  it('keeps application and domain free of NestJS and Prisma imports', () => {
    const basePath = join(process.cwd(), 'src/entities/machine-usage');
    const files = [
      'domain/errors.ts',
      'application/machine-usage.ports.ts',
      'application/machine-usage.types.ts',
      'application/machine-usage.validation.ts',
      'application/use-cases/create-machine-usage.use-case.ts',
      'application/use-cases/find-all-machine-usages.use-case.ts',
      'application/use-cases/find-machine-usage.use-case.ts',
      'application/use-cases/update-machine-usage.use-case.ts',
    ];

    const contents = files.map((file) => readFileSync(join(basePath, file), 'utf8')).join('\n');

    expect(contents).not.toContain('@nestjs/common');
    expect(contents).not.toContain('PrismaService');
    expect(contents).not.toContain('prisma/generated');
  });

  describe('FindAllMachineUsagesUseCase', () => {
    it('returns only machine usages for the provided company', async () => {
      const { repository } = createPorts();
      repository.findAllByCompanyId.mockResolvedValue([baseMachineUsage]);

      const useCase = new FindAllMachineUsagesUseCase(repository as never);

      await expect(useCase.execute('company-1')).resolves.toEqual([baseMachineUsage]);
      expect(repository.findAllByCompanyId).toHaveBeenCalledWith('company-1');
    });

    it('returns an empty list for another company scope', async () => {
      const { repository } = createPorts();
      repository.findAllByCompanyId.mockResolvedValue([]);

      const useCase = new FindAllMachineUsagesUseCase(repository as never);

      await expect(useCase.execute('company-2')).resolves.toEqual([]);
      expect(repository.findAllByCompanyId).toHaveBeenCalledWith('company-2');
    });
  });

  describe('FindMachineUsageUseCase', () => {
    it('returns a machine usage by id within the current company', async () => {
      const { repository } = createPorts();
      repository.findByIdForCompany.mockResolvedValue(baseMachineUsage);

      const useCase = new FindMachineUsageUseCase(repository as never);

      await expect(useCase.execute('usage-1', 'company-1')).resolves.toEqual(baseMachineUsage);
      expect(repository.findByIdForCompany).toHaveBeenCalledWith('usage-1', 'company-1');
    });

    it('rejects a cross-tenant machine usage target', async () => {
      const { repository } = createPorts();
      repository.findByIdForCompany.mockResolvedValue(null);

      const useCase = new FindMachineUsageUseCase(repository as never);

      await expect(useCase.execute('usage-1', 'company-2')).rejects.toBeInstanceOf(
        EntityNotFoundError,
      );
      expect(repository.findByIdForCompany).toHaveBeenCalledWith('usage-1', 'company-2');
    });
  });

  describe('CreateMachineUsageUseCase', () => {
    let repository: any;
    let machineReader: any;
    let taskReader: any;
    let userReader: any;
    let useCase: CreateMachineUsageUseCase;

    beforeEach(() => {
      ({ repository, machineReader, taskReader, userReader } = createPorts());
      useCase = new CreateMachineUsageUseCase(repository, machineReader, taskReader, userReader);
    });

    it.each([
      ['machineId', undefined],
      ['taskId', undefined],
      ['operatorId', undefined],
    ])('rejects missing required %s', async (field, value) => {
      const input: CreateMachineUsageInput = {
        machineId: 'machine-1',
        taskId: 'task-1',
        operatorId: 'user-1',
        intialFuel: 12,
      };

      (input as Record<string, unknown>)[field] = value;

      await expect(useCase.execute('company-1', input)).rejects.toBeInstanceOf(InvalidInputError);
    });

    it('rejects a machine that belongs to another company', async () => {
      machineReader.findByIdForCompany.mockResolvedValue(null);
      machineReader.findById.mockResolvedValue({ id: 'machine-1', status: 'ACTIVA' as MachineStatusValue });
      taskReader.findByIdWithOperatorsForCompany.mockResolvedValue({
        id: 'task-1',
        operators: [{ id: 'user-1' }],
      });
      taskReader.findByIdWithOperators.mockResolvedValue({
        id: 'task-1',
        operators: [{ id: 'user-1' }],
      });
      userReader.findByIdForCompany.mockResolvedValue({ id: 'user-1' });
      userReader.findById.mockResolvedValue({ id: 'user-1' });

      await expect(
        useCase.execute('company-1', {
          machineId: 'machine-1',
          taskId: 'task-1',
          operatorId: 'user-1',
          intialFuel: 12,
        }),
      ).rejects.toBeInstanceOf(InvalidRelationError);

      expect(machineReader.findByIdForCompany).toHaveBeenCalledWith('machine-1', 'company-1');
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('rejects a task that belongs to another company', async () => {
      machineReader.findByIdForCompany.mockResolvedValue({ id: 'machine-1', status: 'ACTIVA' });
      machineReader.findById.mockResolvedValue({ id: 'machine-1', status: 'ACTIVA' });
      taskReader.findByIdWithOperatorsForCompany.mockResolvedValue(null);
      taskReader.findByIdWithOperators.mockResolvedValue({
        id: 'task-1',
        operators: [{ id: 'user-1' }],
      });
      userReader.findByIdForCompany.mockResolvedValue({ id: 'user-1' });
      userReader.findById.mockResolvedValue({ id: 'user-1' });

      await expect(
        useCase.execute('company-1', {
          machineId: 'machine-1',
          taskId: 'task-1',
          operatorId: 'user-1',
          intialFuel: 12,
        }),
      ).rejects.toBeInstanceOf(InvalidRelationError);

      expect(taskReader.findByIdWithOperatorsForCompany).toHaveBeenCalledWith(
        'task-1',
        'company-1',
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('records hours and hectares on the task-linked usage and rejects invalid area without creating', async () => {
      machineReader.findByIdForCompany.mockResolvedValue({ id: 'machine-1', status: 'ACTIVA' });
      taskReader.findByIdWithOperatorsForCompany.mockResolvedValue({ id: 'task-1', operators: [{ id: 'user-1' }] });
      userReader.findByIdForCompany.mockResolvedValue({ id: 'user-1' });
      repository.create.mockResolvedValue({ ...baseMachineUsage, hectares: 7 });
      await useCase.execute('company-1', {
        machineId: 'machine-1', taskId: 'task-1', operatorId: 'user-1', usageHours: 2, hectares: 7,
      });
      expect(repository.create).toHaveBeenCalledWith({ machineId: 'machine-1', taskId: 'task-1', operatorId: 'user-1', initialFuel: undefined, usageHours: 2, hectares: 7 });
      repository.create.mockClear();
      await expect(useCase.execute('company-1', {
        machineId: 'machine-1', taskId: 'task-1', operatorId: 'user-1', hectares: -1,
      })).rejects.toBeInstanceOf(InvalidInputError);
      expect(repository.create).not.toHaveBeenCalled();
    });

    // The mobile app shows these texts to the operator as they are.
    describe('rejection texts in Spanish', () => {
      const input = { machineId: 'machine-1', taskId: 'task-1', operatorId: 'user-1', usageHours: 2 };

      beforeEach(() => {
        machineReader.findByIdForCompany.mockResolvedValue({ id: 'machine-1', status: 'ACTIVA' });
        taskReader.findByIdWithOperatorsForCompany.mockResolvedValue({ id: 'task-1', operators: [{ id: 'user-1' }] });
        userReader.findByIdForCompany.mockResolvedValue({ id: 'user-1' });
      });

      it('names an operator that is not assigned to the task', async () => {
        taskReader.findByIdWithOperatorsForCompany.mockResolvedValue({ id: 'task-1', operators: [] });

        await expect(useCase.execute('company-1', input)).rejects.toThrow('El operario no está asignado a la tarea');
      });

      it('names a machine of another company', async () => {
        machineReader.findByIdForCompany.mockResolvedValue(null);
        machineReader.findById.mockResolvedValue({ id: 'machine-1', status: 'ACTIVA' });

        await expect(useCase.execute('company-1', input)).rejects.toThrow('La máquina no pertenece a la firma');
      });

      it.each(['MANTENIMIENTO', 'FUERA_SERVICIO'])('stores the work already done with a machine that is now %s', async (status) => {
        machineReader.findByIdForCompany.mockResolvedValue({ id: 'machine-1', status });
        repository.create.mockResolvedValue({ id: 'usage-1' });

        await expect(useCase.execute('company-1', input)).resolves.toEqual({ id: 'usage-1' });
        expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ machineId: 'machine-1' }));
      });

      it('names the field with a wrong value', async () => {
        await expect(useCase.execute('company-1', { ...input, hectares: -1 })).rejects.toThrow(
          'El campo hectares debe ser un número mayor que 0',
        );
      });
    });

    it('records the captured work date and notes on creation', async () => {
      const { repository, machineReader, taskReader, userReader } = createPorts();
      machineReader.findByIdForCompany.mockResolvedValue({ id: 'machine-1', status: 'ACTIVA' });
      taskReader.findByIdWithOperatorsForCompany.mockResolvedValue({ id: 'task-1', operators: [{ id: 'user-1' }] });
      userReader.findByIdForCompany.mockResolvedValue({ id: 'user-1' });
      repository.create.mockResolvedValue(baseMachineUsage);
      const useCase = new CreateMachineUsageUseCase(repository, machineReader, taskReader, userReader);

      await useCase.execute('company-1', {
        machineId: 'machine-1',
        taskId: 'task-1',
        operatorId: 'user-1',
        usageHours: 2,
        workDate: '2026-03-08',
        observations: '  Turno noche  ',
      });

      expect(repository.create).toHaveBeenCalledWith({
        machineId: 'machine-1',
        taskId: 'task-1',
        operatorId: 'user-1',
        initialFuel: undefined,
        usageHours: 2,
        workDate: new Date('2026-03-08T00:00:00.000Z'),
        observations: 'Turno noche',
      });
    });

    it('rejects an invalid work date or overlong notes without writing', async () => {
      const { repository, machineReader, taskReader, userReader } = createPorts();
      machineReader.findByIdForCompany.mockResolvedValue({ id: 'machine-1', status: 'ACTIVA' });
      taskReader.findByIdWithOperatorsForCompany.mockResolvedValue({ id: 'task-1', operators: [{ id: 'user-1' }] });
      userReader.findByIdForCompany.mockResolvedValue({ id: 'user-1' });
      const useCase = new CreateMachineUsageUseCase(repository, machineReader, taskReader, userReader);
      const base = { machineId: 'machine-1', taskId: 'task-1', operatorId: 'user-1', usageHours: 2 };

      await expect(useCase.execute('company-1', { ...base, workDate: 'ayer' })).rejects.toBeInstanceOf(InvalidInputError);
      await expect(useCase.execute('company-1', { ...base, observations: 'x'.repeat(1001) })).rejects.toBeInstanceOf(InvalidInputError);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('creates a machine usage inside the current company scope', async () => {
      machineReader.findByIdForCompany.mockResolvedValue({ id: 'machine-1', status: 'ACTIVA' });
      taskReader.findByIdWithOperatorsForCompany.mockResolvedValue({
        id: 'task-1',
        operators: [{ id: 'user-1' }],
      });
      userReader.findByIdForCompany.mockResolvedValue({ id: 'user-1' });
      repository.create.mockResolvedValue(baseMachineUsage);

      await expect(
        useCase.execute('company-1', {
          machineId: 'machine-1',
          taskId: 'task-1',
          operatorId: 'user-1',
          intialFuel: 12,
        }),
      ).resolves.toEqual(baseMachineUsage);

      expect(machineReader.findByIdForCompany).toHaveBeenCalledWith('machine-1', 'company-1');
      expect(taskReader.findByIdWithOperatorsForCompany).toHaveBeenCalledWith(
        'task-1',
        'company-1',
      );
      expect(userReader.findByIdForCompany).toHaveBeenCalledWith('user-1', 'company-1');
      expect(repository.create).toHaveBeenCalledWith({
        machineId: 'machine-1',
        taskId: 'task-1',
        operatorId: 'user-1',
        initialFuel: 12,
      });
    });
  });

  describe('Idempotent task usage', () => {
    const id = '41340853-9aa7-464c-98e7-6ea5d03faec1';
    const input = { id, machineId: 'machine-1', taskId: 'task-1', operatorId: 'user-1', usageHours: 2 };
    const existing = { ...baseMachineUsage, id, operatorId: 'user-1', initialFuel: null, usageHours: 2, observations: null, workDate: null };
    const setup = () => {
      const { repository, machineReader, taskReader, userReader } = createPorts();
      machineReader.findByIdForCompany.mockResolvedValue({ id: 'machine-1', status: 'ACTIVA' });
      taskReader.findByIdWithOperatorsForCompany.mockResolvedValue({ id: 'task-1', operators: [{ id: 'user-1' }] });
      userReader.findByIdForCompany.mockResolvedValue({ id: 'user-1' });
      return { repository, useCase: new CreateMachineUsageUseCase(repository, machineReader, taskReader, userReader) };
    };

    it('rejects another operator identity before reading or writing anything', async () => {
      const { repository, useCase } = setup();
      await expect(useCase.execute('company-1', input, { id: 'other-user', role: 'OPERARIO' })).rejects.toBeInstanceOf(InvalidRelationError);
      expect(repository.findByIdForCompany).not.toHaveBeenCalled();
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('returns a verified retry without another write and rejects a changed payload', async () => {
      const { repository, useCase } = setup();
      repository.findByIdForCompany.mockResolvedValue(existing);
      await expect(useCase.execute('company-1', input, { id: 'user-1', role: 'OPERARIO' })).resolves.toEqual(existing);
      await expect(useCase.execute('company-1', { ...input, usageHours: 3 })).rejects.toThrow('Ya existe un uso de maquinaria con el mismo id y otros datos');
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('treats a changed captured date or notes as a different payload', async () => {
      const captured = { ...existing, workDate: new Date('2026-03-08T00:00:00.000Z'), observations: 'Turno noche' };
      const { repository, useCase } = setup();
      repository.findByIdForCompany.mockResolvedValue(captured);
      await expect(useCase.execute('company-1', { ...input, workDate: '2026-03-08', observations: 'Turno noche' })).resolves.toEqual(captured);
      await expect(useCase.execute('company-1', { ...input, workDate: '2026-03-09', observations: 'Turno noche' })).rejects.toThrow('Ya existe un uso de maquinaria con el mismo id y otros datos');
      await expect(useCase.execute('company-1', { ...input, workDate: '2026-03-08', observations: 'Otro turno' })).rejects.toThrow('Ya existe un uso de maquinaria con el mismo id y otros datos');
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('reconciles a simultaneous duplicate after the unique ID constraint without duplicating', async () => {
      const { repository, useCase } = setup();
      repository.findByIdForCompany.mockResolvedValueOnce(null).mockResolvedValueOnce(existing);
      repository.create.mockRejectedValue(new DuplicateUsageIdError());
      await expect(useCase.execute('company-1', input)).resolves.toEqual(existing);
      expect(repository.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('UpdateMachineUsageUseCase', () => {
    let repository: any;
    let useCase: UpdateMachineUsageUseCase;

    beforeEach(() => {
      ({ repository } = createPorts());
      useCase = new UpdateMachineUsageUseCase(repository as never);
    });

    it('rejects a missing machine usage in the current company', async () => {
      repository.findByIdForCompany.mockResolvedValue(null);

      await expect(useCase.execute('usage-1', 'company-2', { initialFuel: 10 })).rejects.toBeInstanceOf(
        EntityNotFoundError,
      );
      expect(repository.findByIdForCompany).toHaveBeenCalledWith('usage-1', 'company-2');
    });

    it('records task-linked hectares and rejects invalid area without writing', async () => {
      repository.findByIdForCompany.mockResolvedValue(baseMachineUsage);
      repository.updateForCompany.mockResolvedValue({ ...baseMachineUsage, hectares: 12.5 });
      await useCase.execute('usage-1', 'company-1', { hectares: 12.5 } as unknown as UpdateMachineUsageInput);
      expect(repository.updateForCompany).toHaveBeenCalledWith('usage-1', 'company-1', { hectares: 12.5 });

      repository.updateForCompany.mockClear();
      await expect(useCase.execute('usage-1', 'company-1', { hectares: -1 } as unknown as UpdateMachineUsageInput)).rejects.toBeInstanceOf(InvalidInputError);
      expect(repository.updateForCompany).not.toHaveBeenCalled();
    });

    it('updates a machine usage inside the current company scope', async () => {
      repository.findByIdForCompany.mockResolvedValue(baseMachineUsage);
      repository.updateForCompany.mockResolvedValue({
        ...baseMachineUsage,
        finalFuel: 8,
      });

      await expect(
        useCase.execute('usage-1', 'company-1', {
          initialFuel: 11,
          finalFuel: 8,
          usageHours: 2.5,
          observations: 'updated',
        }),
      ).resolves.toEqual({
        ...baseMachineUsage,
        finalFuel: 8,
      });

      expect(repository.findByIdForCompany).toHaveBeenCalledWith('usage-1', 'company-1');
      expect(repository.updateForCompany).toHaveBeenCalledWith('usage-1', 'company-1', {
        initialFuel: 11,
        finalFuel: 8,
        usageHours: 2.5,
        observations: 'updated',
      });
    });
  });
});
