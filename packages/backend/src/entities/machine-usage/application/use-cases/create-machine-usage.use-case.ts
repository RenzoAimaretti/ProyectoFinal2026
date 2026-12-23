import { DuplicateUsageIdError, EntityNotFoundError, InvalidRelationError } from '../../domain/errors';
import {
  MachineReaderPort,
  MachineUsageRepositoryPort,
  TaskReaderPort,
  UserReaderPort,
} from '../machine-usage.ports';
import { CreateMachineUsageInput, MachineUsageRecord } from '../machine-usage.types';
import { assertOptionalClientId, assertOptionalNotes, assertOptionalPositiveNumber, assertOptionalWorkDate, assertRequiredString } from '../machine-usage.validation';

export class CreateMachineUsageUseCase {
  constructor(
    private readonly repository: MachineUsageRepositoryPort,
    private readonly machineReader: MachineReaderPort,
    private readonly taskReader: TaskReaderPort,
    private readonly userReader: UserReaderPort,
  ) {}

  async execute(companyId: string, input: CreateMachineUsageInput, actor?: { id: string; role: string }): Promise<MachineUsageRecord> {
    const id = assertOptionalClientId(input?.id);
    const machineId = assertRequiredString(input?.machineId, 'machineId');
    const taskId = assertRequiredString(input?.taskId, 'taskId');
    const operatorId = assertRequiredString(input?.operatorId, 'operatorId');
    if (actor?.role === 'OPERARIO' && actor.id !== operatorId) {
      throw new InvalidRelationError('Un operario solo puede cargar sus propios usos de maquinaria');
    }
    const usageHours = assertOptionalPositiveNumber(input?.usageHours, 'usageHours');
    const hectares = assertOptionalPositiveNumber(input?.hectares, 'hectares');
    const workDate = assertOptionalWorkDate(input?.workDate);
    const observations = assertOptionalNotes(input?.observations);

    const machine = await this.machineReader.findByIdForCompany(machineId, companyId);
    if (!machine) {
      if (await this.machineReader.findById(machineId)) {
        throw new InvalidRelationError('La máquina no pertenece a la firma');
      }

      throw new EntityNotFoundError('No se encontró la máquina, la tarea o el operario');
    }

    const task = await this.taskReader.findByIdWithOperatorsForCompany(taskId, companyId);
    if (!task) {
      if (await this.taskReader.findByIdWithOperators(taskId)) {
        throw new InvalidRelationError('La tarea no pertenece a la firma');
      }

      throw new EntityNotFoundError('No se encontró la máquina, la tarea o el operario');
    }

    const operator = await this.userReader.findByIdForCompany(operatorId, companyId);
    if (!operator) {
      if (await this.userReader.findById(operatorId)) {
        throw new InvalidRelationError('El operario no pertenece a la firma');
      }

      throw new EntityNotFoundError('No se encontró la máquina, la tarea o el operario');
    }

    if (!task.operators.some((taskOperator) => taskOperator.id === operator.id)) {
      throw new InvalidRelationError('El operario no está asignado a la tarea');
    }

    const matchesRetry = (existing: MachineUsageRecord | null): existing is MachineUsageRecord =>
      existing !== null && existing.machineId === machineId && existing.taskId === taskId &&
      existing.operatorId === operatorId && existing.initialFuel === (input?.intialFuel ?? null) &&
      existing.usageHours === (usageHours ?? null) && existing.hectares === (hectares ?? null) &&
      (existing.workDate?.getTime() ?? null) === (workDate?.getTime() ?? null) &&
      existing.observations === (observations ?? null);

    if (id) {
      const existing = await this.repository.findByIdForCompany(id, companyId);
      if (existing) {
        if (matchesRetry(existing)) return existing;
        throw new DuplicateUsageIdError();
      }
    }

    // The machine status is not checked: a usage is work already done, and it can
    // reach the server after the machine broke down (sent later from the field).
    try {
      return await this.repository.create({
        ...(id ? { id } : {}),
        operatorId,
        machineId,
        taskId,
        initialFuel: input?.intialFuel,
        ...(usageHours !== undefined ? { usageHours } : {}),
        ...(hectares !== undefined ? { hectares } : {}),
        ...(workDate !== undefined ? { workDate } : {}),
        ...(observations !== undefined ? { observations } : {}),
      });
    } catch (error) {
      if (id && error instanceof DuplicateUsageIdError) {
        const existing = await this.repository.findByIdForCompany(id, companyId);
        if (matchesRetry(existing)) return existing;
      }
      throw error;
    }
  }
}
