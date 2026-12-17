import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DuplicateEntityError,
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
  TaskScheduleConflictError,
} from '../../domain/errors';
import { CreateTaskInput, TaskStatusValue, UpdateTaskInput } from '../task.types';
import { AddTaskOperatorUseCase } from './add-task-operator.use-case';
import { CreateTaskUseCase } from './create-task.use-case';
import { DeleteTaskUseCase } from './delete-task.use-case';
import { FindAllTasksUseCase } from './find-all-tasks.use-case';
import { FindTaskUseCase } from './find-task.use-case';
import { RemoveTaskOperatorUseCase } from './remove-task-operator.use-case';
import { UpdateTaskUseCase } from './update-task.use-case';

const baseTask = {
  id: 'task-1',
  lotId: 'lot-1',
  laborTypeId: 'labor-type-1',
  status: 'PENDIENTE' as TaskStatusValue,
  startedAt: new Date('2026-01-10T00:00:00.000Z'),
  finishedAt: null,
  updatedTaskAt: null,
  createdAt: new Date('2026-01-11T00:00:00.000Z'),
  updatedAt: new Date('2026-01-12T00:00:00.000Z'),
  version: 1,
  deleted: false,
};

const baseTaskWithOperators = {
  ...baseTask,
  operators: [{ id: 'user-1' }],
};

function createPorts() {
  return {
    repository: {
      findAllByTenantId: jest.fn(),
      findByIdForTenant: jest.fn(),
      findByIdWithOperatorsForTenant: jest.fn(),
      create: jest.fn(),
      updateForTenant: jest.fn(),
      addOperatorForTenant: jest.fn(),
      removeOperatorForTenant: jest.fn(),
      deleteForTenant: jest.fn(),
      findScheduleCandidatesForOperators: jest.fn().mockResolvedValue([]),
    },
    lotReader: {
      findByIdForTenant: jest.fn(),
    },
    laborTypeReader: {
      findByIdForTenant: jest.fn(),
    },
    userReader: {
      findByIdForTenant: jest.fn(),
    },
    recipeSourceReader: {
      findByIdForTenant: jest.fn(),
    },
  };
}

describe('Task use cases', () => {
  it('keeps application and domain free of NestJS and Prisma imports', () => {
    const basePath = join(process.cwd(), 'src/entities/task');
    const files = [
      'domain/errors.ts',
      'application/task.ports.ts',
      'application/task.types.ts',
      'application/task.validation.ts',
      'application/use-cases/add-task-operator.use-case.ts',
      'application/use-cases/create-task.use-case.ts',
      'application/use-cases/delete-task.use-case.ts',
      'application/use-cases/find-all-tasks.use-case.ts',
      'application/use-cases/find-task.use-case.ts',
      'application/use-cases/remove-task-operator.use-case.ts',
      'application/use-cases/update-task.use-case.ts',
    ];

    const contents = files
      .map((file) => readFileSync(join(basePath, file), 'utf8'))
      .join('\n');

    expect(contents).not.toContain('@nestjs/common');
    expect(contents).not.toContain('PrismaService');
    expect(contents).not.toContain('prisma/generated');
  });

  describe('FindAllTasksUseCase', () => {
    it('returns only tasks for the provided company', async () => {
      const { repository } = createPorts();
      repository.findAllByTenantId.mockResolvedValue([baseTask]);

      const useCase: any = new FindAllTasksUseCase(repository as never);

      await expect(useCase.execute('company-1')).resolves.toEqual([baseTask]);
      expect(repository.findAllByTenantId).toHaveBeenCalledWith('company-1');
    });

    it('returns an empty list when there are no tasks', async () => {
      const { repository } = createPorts();
      repository.findAllByTenantId.mockResolvedValue([]);

      const useCase: any = new FindAllTasksUseCase(repository as never);

      await expect(useCase.execute('company-2')).resolves.toEqual([]);
      expect(repository.findAllByTenantId).toHaveBeenCalledWith('company-2');
    });
  });

  describe('FindTaskUseCase', () => {
    it('returns a task by id within the current company', async () => {
      const { repository } = createPorts();
      repository.findByIdForTenant.mockResolvedValue(baseTask);

      const useCase: any = new FindTaskUseCase(repository as never);

      await expect(useCase.execute('task-1', 'company-1')).resolves.toEqual(baseTask);
      expect(repository.findByIdForTenant).toHaveBeenCalledWith('task-1', 'company-1');
    });

    it('rejects missing tasks outside the current company', async () => {
      const { repository } = createPorts();
      repository.findByIdForTenant.mockResolvedValue(null);

      const useCase: any = new FindTaskUseCase(repository as never);

      await expect(useCase.execute('task-1', 'company-2')).rejects.toBeInstanceOf(
        EntityNotFoundError,
      );
      expect(repository.findByIdForTenant).toHaveBeenCalledWith('task-1', 'company-2');
    });
  });

  describe('CreateTaskUseCase', () => {
    let repository: any;
    let lotReader: any;
    let laborTypeReader: any;
    let recipeSourceReader: any;
    let userReader: any;
    let useCase: any;

    beforeEach(() => {
      ({ repository, lotReader, laborTypeReader, recipeSourceReader, userReader } =
        createPorts());
      useCase = new CreateTaskUseCase(
        repository as never,
        lotReader as never,
        laborTypeReader as never,
        recipeSourceReader as never,
        userReader as never,
      );
    });

    it.each([
      ['lotId', undefined],
      ['laborTypeId', undefined],
      ['startedAt', undefined],
    ])('rejects missing required %s', async (field, value) => {
      const input: CreateTaskInput = {
        lotId: 'lot-1',
        laborTypeId: 'labor-type-1',
        startedAt: '2026-01-10',
      };

      (input as Record<string, unknown>)[field] = value;

      await expect(useCase.execute('company-1', input)).rejects.toBeInstanceOf(InvalidInputError);
    });

    it('rejects invalid startedAt', async () => {
      await expect(
        useCase.execute('company-1', {
          lotId: 'lot-1',
          laborTypeId: 'labor-type-1',
          startedAt: 'not-a-date',
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it('rejects a lot that belongs to another company', async () => {
      lotReader.findByIdForTenant.mockResolvedValue(null);

      await expect(
        useCase.execute('company-1', {
          lotId: 'lot-1',
          laborTypeId: 'labor-type-1',
          startedAt: '2026-01-10',
        }),
      ).rejects.toBeInstanceOf(InvalidRelationError);

      expect(lotReader.findByIdForTenant).toHaveBeenCalledWith('lot-1', 'company-1');
    });

    it('rejects a labor type that belongs to another company', async () => {
      lotReader.findByIdForTenant.mockResolvedValue({ id: 'lot-1' });
      laborTypeReader.findByIdForTenant.mockResolvedValue(null);

      await expect(
        useCase.execute('company-1', {
          lotId: 'lot-1',
          laborTypeId: 'labor-type-1',
          startedAt: '2026-01-10',
        }),
      ).rejects.toBeInstanceOf(InvalidRelationError);

      expect(laborTypeReader.findByIdForTenant).toHaveBeenCalledWith(
        'labor-type-1',
        'company-1',
      );
    });

    it('creates a task with company-scoped relations', async () => {
      lotReader.findByIdForTenant.mockResolvedValue({ id: 'lot-1' });
      laborTypeReader.findByIdForTenant.mockResolvedValue({ id: 'labor-type-1' });
      repository.create.mockResolvedValue(baseTask);

      await expect(
        useCase.execute('company-1', {
          lotId: 'lot-1',
          laborTypeId: 'labor-type-1',
          startedAt: '2026-01-10',
        }),
      ).resolves.toEqual(baseTask);

      expect(lotReader.findByIdForTenant).toHaveBeenCalledWith('lot-1', 'company-1');
      expect(laborTypeReader.findByIdForTenant).toHaveBeenCalledWith(
        'labor-type-1',
        'company-1',
      );
      expect(repository.create).toHaveBeenCalledWith({
        lotId: 'lot-1',
        laborTypeId: 'labor-type-1',
        startedAt: new Date('2026-01-10'),
      });
    });

    it('marks a task as SIN_RECETA when its labor type requires a prescription', async () => {
      lotReader.findByIdForTenant.mockResolvedValue({ id: 'lot-1' });
      laborTypeReader.findByIdForTenant.mockResolvedValue({
        id: 'labor-type-1',
        requiresPrescription: true,
      });
      repository.create.mockResolvedValue({
        ...baseTask,
        prescriptionStatus: 'SIN_RECETA',
      });

      await expect(
        useCase.execute('company-1', {
          lotId: 'lot-1',
          laborTypeId: 'labor-type-1',
          startedAt: '2026-01-10',
        }),
      ).resolves.toEqual({ ...baseTask, prescriptionStatus: 'SIN_RECETA' });

      expect(repository.create).toHaveBeenCalledWith({
        lotId: 'lot-1',
        laborTypeId: 'labor-type-1',
        startedAt: new Date('2026-01-10'),
        prescriptionStatus: 'SIN_RECETA',
      });
    });

    it('leaves the model default NO_REQUIERE when the type does not require a prescription', async () => {
      lotReader.findByIdForTenant.mockResolvedValue({ id: 'lot-1' });
      laborTypeReader.findByIdForTenant.mockResolvedValue({
        id: 'labor-type-1',
        requiresPrescription: false,
      });
      repository.create.mockResolvedValue({
        ...baseTask,
        prescriptionStatus: 'NO_REQUIERE',
      });

      await expect(
        useCase.execute('company-1', {
          lotId: 'lot-1',
          laborTypeId: 'labor-type-1',
          startedAt: '2026-01-10',
        }),
      ).resolves.toEqual({ ...baseTask, prescriptionStatus: 'NO_REQUIERE' });

      expect(repository.create).toHaveBeenCalledWith({
        lotId: 'lot-1',
        laborTypeId: 'labor-type-1',
        startedAt: new Date('2026-01-10'),
      });
    });

    it('attaches the source recipe when creating a re-application task', async () => {
      lotReader.findByIdForTenant.mockResolvedValue({ id: 'lot-1' });
      laborTypeReader.findByIdForTenant.mockResolvedValue({
        id: 'labor-type-1',
        requiresPrescription: true,
      });
      recipeSourceReader.findByIdForTenant.mockResolvedValue({
        id: 'recipe-1',
        lotId: 'lot-1',
      });
      repository.create.mockResolvedValue({ ...baseTask, sourceRecipeId: 'recipe-1' });

      await expect(
        useCase.execute('company-1', {
          lotId: 'lot-1',
          laborTypeId: 'labor-type-1',
          startedAt: '2026-01-10',
          sourceRecipeId: 'recipe-1',
        }),
      ).resolves.toEqual({ ...baseTask, sourceRecipeId: 'recipe-1' });

      expect(recipeSourceReader.findByIdForTenant).toHaveBeenCalledWith(
        'recipe-1',
        'company-1',
      );
      expect(repository.create).toHaveBeenCalledWith({
        lotId: 'lot-1',
        laborTypeId: 'labor-type-1',
        startedAt: new Date('2026-01-10'),
        sourceRecipeId: 'recipe-1',
        prescriptionStatus: 'SIN_RECETA',
      });
    });

    it('rejects a source recipe outside the tenant', async () => {
      lotReader.findByIdForTenant.mockResolvedValue({ id: 'lot-1' });
      laborTypeReader.findByIdForTenant.mockResolvedValue({ id: 'labor-type-1' });
      recipeSourceReader.findByIdForTenant.mockResolvedValue(null);

      await expect(
        useCase.execute('company-1', {
          lotId: 'lot-1',
          laborTypeId: 'labor-type-1',
          startedAt: '2026-01-10',
          sourceRecipeId: 'recipe-foreign',
        }),
      ).rejects.toBeInstanceOf(InvalidRelationError);

      expect(repository.create).not.toHaveBeenCalled();
    });

    it('rejects a source recipe that belongs to another lot', async () => {
      lotReader.findByIdForTenant.mockResolvedValue({ id: 'lot-1' });
      laborTypeReader.findByIdForTenant.mockResolvedValue({ id: 'labor-type-1' });
      recipeSourceReader.findByIdForTenant.mockResolvedValue({
        id: 'recipe-1',
        lotId: 'lot-other',
      });

      await expect(
        useCase.execute('company-1', {
          lotId: 'lot-1',
          laborTypeId: 'labor-type-1',
          startedAt: '2026-01-10',
          sourceRecipeId: 'recipe-1',
        }),
      ).rejects.toBeInstanceOf(InvalidRelationError);

      expect(repository.create).not.toHaveBeenCalled();
    });

    it('creates a task with an operator when the schedule is free', async () => {
      lotReader.findByIdForTenant.mockResolvedValue({ id: 'lot-1' });
      laborTypeReader.findByIdForTenant.mockResolvedValue({ id: 'labor-type-1' });
      userReader.findByIdForTenant.mockResolvedValue({ id: 'op-1', role: 'OPERARIO' });
      repository.findScheduleCandidatesForOperators.mockResolvedValue([]);
      repository.create.mockResolvedValue({ ...baseTask, operators: [{ id: 'op-1' }] });

      await useCase.execute('company-1', {
        lotId: 'lot-1',
        laborTypeId: 'labor-type-1',
        startedAt: '2026-01-10T09:00:00.000Z',
        operatorId: 'op-1',
      });

      expect(repository.findScheduleCandidatesForOperators).toHaveBeenCalledWith(
        'company-1',
        ['op-1'],
        new Date('2026-01-10T09:00:00.000Z'),
      );
      expect(repository.create).toHaveBeenCalledWith({
        lotId: 'lot-1',
        laborTypeId: 'labor-type-1',
        startedAt: new Date('2026-01-10T09:00:00.000Z'),
        operatorId: 'op-1',
      });
    });

    it('rejects creating a task when the operator has an overlapping schedule', async () => {
      lotReader.findByIdForTenant.mockResolvedValue({ id: 'lot-1' });
      laborTypeReader.findByIdForTenant.mockResolvedValue({ id: 'labor-type-1' });
      userReader.findByIdForTenant.mockResolvedValue({ id: 'op-1', role: 'OPERARIO' });
      repository.findScheduleCandidatesForOperators.mockResolvedValue([
        {
          id: 'task-existing',
          startedAt: new Date('2026-01-10T09:00:00.000Z'),
          finishedAt: null,
          operators: [{ id: 'op-1' }],
        },
      ]);

      await expect(
        useCase.execute('company-1', {
          lotId: 'lot-1',
          laborTypeId: 'labor-type-1',
          startedAt: '2026-01-10T09:00:00.000Z',
          operatorId: 'op-1',
        }),
      ).rejects.toBeInstanceOf(TaskScheduleConflictError);

      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe('UpdateTaskUseCase', () => {
    let repository: any;
    let lotReader: any;
    let laborTypeReader: any;
    let userReader: any;
    let useCase: any;

    beforeEach(() => {
      ({ repository, lotReader, laborTypeReader, userReader } = createPorts());
      useCase = new UpdateTaskUseCase(
        repository as never,
        lotReader as never,
        laborTypeReader as never,
        userReader as never,
      );
    });

    it.each([undefined, {}])('rejects empty update payload %p', async (input) => {
      await expect(useCase.execute('task-1', 'company-1', input as UpdateTaskInput)).rejects.toBeInstanceOf(
        InvalidInputError,
      );
    });

    it('rejects missing task in the current company', async () => {
      repository.findByIdForTenant.mockResolvedValue(null);

      await expect(useCase.execute('task-1', 'company-2', { status: 'EN_PROGRESO' })).rejects.toBeInstanceOf(
        EntityNotFoundError,
      );
      expect(repository.findByIdForTenant).toHaveBeenCalledWith('task-1', 'company-2');
    });

    it('updates a task within the current company', async () => {
      repository.findByIdForTenant.mockResolvedValue(baseTask);
      repository.updateForTenant.mockResolvedValue({
        ...baseTask,
        status: 'EN_PROGRESO',
      });

      await expect(
        useCase.execute('task-1', 'company-1', {
          status: 'EN_PROGRESO',
          startedAt: '2026-01-15',
          finishedAt: '2026-01-16',
        }),
      ).resolves.toEqual({
        ...baseTask,
        status: 'EN_PROGRESO',
      });

      expect(repository.findByIdForTenant).toHaveBeenCalledWith('task-1', 'company-1');
      expect(repository.updateForTenant).toHaveBeenCalledWith('task-1', 'company-1', {
        status: 'EN_PROGRESO',
        startedAt: new Date('2026-01-15'),
        finishedAt: new Date('2026-01-16'),
      });
    });

    it('updates lot, labor, operator and recomputes prescription status', async () => {
      repository.findByIdForTenant.mockResolvedValue({
        ...baseTask,
        prescriptionStatus: 'SIN_RECETA',
      });
      lotReader.findByIdForTenant.mockResolvedValue({ id: 'lot-2' });
      laborTypeReader.findByIdForTenant.mockResolvedValue({
        id: 'labor-type-2',
        requiresPrescription: false,
      });
      userReader.findByIdForTenant.mockResolvedValue({ id: 'op-1', role: 'OPERARIO' });
      repository.findScheduleCandidatesForOperators.mockResolvedValue([]);
      repository.updateForTenant.mockResolvedValue({ ...baseTask, lotId: 'lot-2' });

      await useCase.execute('task-1', 'company-1', {
        lotId: 'lot-2',
        laborTypeId: 'labor-type-2',
        operatorId: 'op-1',
        startedAt: '2026-01-15T09:00:00.000Z',
        status: 'PENDIENTE',
      });

      expect(repository.updateForTenant).toHaveBeenCalledWith('task-1', 'company-1', {
        lotId: 'lot-2',
        laborTypeId: 'labor-type-2',
        prescriptionStatus: 'NO_REQUIERE',
        operatorId: 'op-1',
        startedAt: new Date('2026-01-15T09:00:00.000Z'),
        status: 'PENDIENTE',
      });
    });

    it('rejects an edit that overlaps another task of the operator', async () => {
      repository.findByIdForTenant.mockResolvedValue({
        ...baseTask,
        operators: [{ id: 'op-1', name: 'Operario 1' }],
      });
      repository.findScheduleCandidatesForOperators.mockResolvedValue([
        {
          id: 'task-existing',
          startedAt: new Date('2026-01-15T10:00:00.000Z'),
          finishedAt: new Date('2026-01-15T12:00:00.000Z'),
          operators: [{ id: 'op-1' }],
        },
      ]);

      await expect(
        useCase.execute('task-1', 'company-1', {
          startedAt: '2026-01-15T11:00:00.000Z',
        }),
      ).rejects.toBeInstanceOf(TaskScheduleConflictError);

      expect(repository.updateForTenant).not.toHaveBeenCalled();
    });

    it('blocks changing the lot of a task that already has a recipe', async () => {
      repository.findByIdForTenant.mockResolvedValue({
        ...baseTask,
        prescriptionStatus: 'CON_RECETA',
      });

      await expect(
        useCase.execute('task-1', 'company-1', { lotId: 'lot-2' }),
      ).rejects.toBeInstanceOf(InvalidRelationError);

      expect(repository.updateForTenant).not.toHaveBeenCalled();
    });
  });

  describe('AddTaskOperatorUseCase', () => {
    let repository: any;
    let userReader: any;
    let useCase: any;

    beforeEach(() => {
      ({ repository, userReader } = createPorts());
      useCase = new (AddTaskOperatorUseCase as any)(repository as never, userReader as never);
    });

    it('rejects a missing task', async () => {
      repository.findByIdWithOperatorsForTenant.mockResolvedValue(null);

      await expect(useCase.execute('task-1', 'user-1', 'company-1')).rejects.toBeInstanceOf(
        EntityNotFoundError,
      );
    });

    it('rejects a missing or foreign operator', async () => {
      repository.findByIdWithOperatorsForTenant.mockResolvedValue({
        ...baseTask,
        operators: [],
      });
      userReader.findByIdForTenant.mockResolvedValue(null);

      await expect(useCase.execute('task-1', 'user-1', 'company-1')).rejects.toBeInstanceOf(
        InvalidRelationError,
      );

      userReader.findByIdForTenant.mockResolvedValue({ id: 'user-1', role: 'ADMIN' });

      await expect(useCase.execute('task-1', 'user-1', 'company-1')).rejects.toBeInstanceOf(
        InvalidRelationError,
      );
    });

    it('rejects duplicate operators', async () => {
      repository.findByIdWithOperatorsForTenant.mockResolvedValue(baseTaskWithOperators);
      userReader.findByIdForTenant.mockResolvedValue({ id: 'user-1', role: 'OPERARIO' });

      await expect(useCase.execute('task-1', 'user-1', 'company-1')).rejects.toBeInstanceOf(
        DuplicateEntityError,
      );
    });

    it('rejects assigning an operator with an overlapping task', async () => {
      repository.findByIdWithOperatorsForTenant.mockResolvedValue({
        ...baseTask,
        startedAt: new Date('2026-01-10T11:00:00.000Z'),
        operators: [],
      });
      userReader.findByIdForTenant.mockResolvedValue({ id: 'user-1', role: 'OPERARIO' });
      repository.findScheduleCandidatesForOperators.mockResolvedValue([
        {
          id: 'task-existing',
          startedAt: new Date('2026-01-10T10:00:00.000Z'),
          finishedAt: new Date('2026-01-10T12:00:00.000Z'),
          operators: [{ id: 'user-1' }],
        },
      ]);

      await expect(useCase.execute('task-1', 'user-1', 'company-1')).rejects.toBeInstanceOf(
        TaskScheduleConflictError,
      );
      expect(repository.addOperatorForTenant).not.toHaveBeenCalled();
    });

    it('adds an operator to a task within the current company', async () => {
      repository.findByIdWithOperatorsForTenant.mockResolvedValue({
        ...baseTask,
        operators: [],
      });
      userReader.findByIdForTenant.mockResolvedValue({ id: 'user-1', role: 'OPERARIO' });

      await expect(useCase.execute('task-1', 'user-1', 'company-1')).resolves.toEqual({
        message: 'Operator with id user-1 added to task with id task-1 successfully',
      });

      expect(repository.findByIdWithOperatorsForTenant).toHaveBeenCalledWith(
        'task-1',
        'company-1',
      );
      expect(userReader.findByIdForTenant).toHaveBeenCalledWith('user-1', 'company-1');
      expect(repository.addOperatorForTenant).toHaveBeenCalledWith(
        'task-1',
        'company-1',
        'user-1',
      );
    });
  });

  describe('RemoveTaskOperatorUseCase', () => {
    let repository: any;
    let userReader: any;
    let useCase: any;

    beforeEach(() => {
      ({ repository, userReader } = createPorts());
      useCase = new (RemoveTaskOperatorUseCase as any)(repository as never, userReader as never);
    });

    it('rejects a missing task', async () => {
      repository.findByIdWithOperatorsForTenant.mockResolvedValue(null);

      await expect(useCase.execute('task-1', 'user-1', 'company-1')).rejects.toBeInstanceOf(
        EntityNotFoundError,
      );
    });

    it('rejects a missing or foreign operator', async () => {
      repository.findByIdWithOperatorsForTenant.mockResolvedValue({
        ...baseTask,
        operators: [],
      });
      userReader.findByIdForTenant.mockResolvedValue(null);

      await expect(useCase.execute('task-1', 'user-1', 'company-1')).rejects.toBeInstanceOf(
        InvalidRelationError,
      );
    });

    it('rejects an unassigned operator', async () => {
      repository.findByIdWithOperatorsForTenant.mockResolvedValue({
        ...baseTask,
        operators: [],
      });
      userReader.findByIdForTenant.mockResolvedValue({ id: 'user-1', role: 'OPERARIO' });

      await expect(useCase.execute('task-1', 'user-1', 'company-1')).rejects.toBeInstanceOf(
        EntityNotFoundError,
      );
    });

    it('removes an operator from a task within the current company', async () => {
      repository.findByIdWithOperatorsForTenant.mockResolvedValue(baseTaskWithOperators);
      userReader.findByIdForTenant.mockResolvedValue({ id: 'user-1', role: 'OPERARIO' });

      await expect(useCase.execute('task-1', 'user-1', 'company-1')).resolves.toEqual({
        message: 'Operator with id user-1 removed from task with id task-1 successfully',
      });

      expect(repository.findByIdWithOperatorsForTenant).toHaveBeenCalledWith(
        'task-1',
        'company-1',
      );
      expect(userReader.findByIdForTenant).toHaveBeenCalledWith('user-1', 'company-1');
      expect(repository.removeOperatorForTenant).toHaveBeenCalledWith(
        'task-1',
        'company-1',
        'user-1',
      );
    });
  });

  describe('DeleteTaskUseCase', () => {
    let repository: any;
    let useCase: any;

    beforeEach(() => {
      ({ repository } = createPorts());
      useCase = new DeleteTaskUseCase(repository as never);
    });

    it('rejects a missing task', async () => {
      repository.findByIdForTenant.mockResolvedValue(null);

      await expect(useCase.execute('task-1', 'company-2')).rejects.toBeInstanceOf(
        EntityNotFoundError,
      );
      expect(repository.deleteForTenant).not.toHaveBeenCalled();
    });

    it('deletes a task and returns legacy message', async () => {
      repository.findByIdForTenant.mockResolvedValue(baseTask);

      await expect(useCase.execute('task-1', 'company-1')).resolves.toEqual({
        message: 'Task with id task-1 deleted successfully',
      });
      expect(repository.findByIdForTenant).toHaveBeenCalledWith('task-1', 'company-1');
      expect(repository.deleteForTenant).toHaveBeenCalledWith('task-1', 'company-1');
    });
  });
});
