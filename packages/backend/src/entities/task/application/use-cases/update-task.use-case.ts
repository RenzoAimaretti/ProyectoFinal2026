import {
  EntityNotFoundError,
  InvalidRelationError,
  TaskScheduleConflictError,
} from '../../domain/errors';
import {
  LaborTypeReaderPort,
  LotReaderPort,
  TaskRepositoryPort,
  UserReaderPort,
} from '../task.ports';
import { findOperatorScheduleConflict } from '../task.schedule';
import { TaskOutput, UpdateTaskData, UpdateTaskInput } from '../task.types';
import {
  assertNonEmptyObject,
  assertRequiredString,
  normalizeNullableId,
  normalizeOptionalDate,
  normalizeTaskStatus,
} from '../task.validation';

export class UpdateTaskUseCase {
  constructor(
    private readonly repository: TaskRepositoryPort,
    private readonly lotReader: LotReaderPort,
    private readonly laborTypeReader: LaborTypeReaderPort,
    private readonly userReader: UserReaderPort,
  ) {}

  async execute(id: string, tenantId: string, input: UpdateTaskInput): Promise<TaskOutput> {
    const payload = assertNonEmptyObject(input);
    const existing = await this.repository.findByIdForTenant(id, tenantId);

    if (!existing) {
      throw new EntityNotFoundError(`Task with id ${id} not found`);
    }

    const data: UpdateTaskData = {};

    if ('status' in payload) {
      data.status = normalizeTaskStatus(payload.status);
    }

    if ('startedAt' in payload) {
      data.startedAt = normalizeOptionalDate(payload.startedAt, 'startedAt');
    }

    if ('finishedAt' in payload) {
      data.finishedAt = normalizeOptionalDate(payload.finishedAt, 'finishedAt');
    }

    if ('lotId' in payload) {
      const lotId = assertRequiredString(payload.lotId, 'lotId');
      if (lotId !== existing.lotId) {
        if (existing.prescriptionStatus === 'CON_RECETA') {
          throw new InvalidRelationError(
            'No se puede cambiar el lote de una tarea que ya tiene receta.',
          );
        }
        if (existing.sourceRecipeId) {
          throw new InvalidRelationError(
            'No se puede cambiar el lote de una tarea de reaplicación.',
          );
        }
        const lot = await this.lotReader.findByIdForTenant(lotId, tenantId);
        if (!lot) {
          throw new InvalidRelationError(
            `Lot with id ${lotId} does not belong to company ${tenantId}`,
          );
        }
        data.lotId = lotId;
      }
    }

    if ('laborTypeId' in payload) {
      const laborTypeId = assertRequiredString(payload.laborTypeId, 'laborTypeId');
      if (laborTypeId !== existing.laborTypeId) {
        if (existing.prescriptionStatus === 'CON_RECETA') {
          throw new InvalidRelationError(
            'No se puede cambiar la labor de una tarea que ya tiene receta.',
          );
        }
        const laborType = await this.laborTypeReader.findByIdForTenant(
          laborTypeId,
          tenantId,
        );
        if (!laborType) {
          throw new InvalidRelationError(
            `Labor type with id ${laborTypeId} does not belong to company ${tenantId}`,
          );
        }
        data.laborTypeId = laborTypeId;
        data.prescriptionStatus =
          laborType.requiresPrescription === true ? 'SIN_RECETA' : 'NO_REQUIERE';
      }
    }

    let requestedOperatorId: string | null | undefined;
    if ('operatorId' in payload) {
      requestedOperatorId = normalizeNullableId(payload.operatorId, 'operatorId');
      if (requestedOperatorId) {
        const user = await this.userReader.findByIdForTenant(
          requestedOperatorId,
          tenantId,
        );
        if (!user || user.role !== 'OPERARIO') {
          throw new InvalidRelationError(
            `Operator with id ${requestedOperatorId} does not belong to company ${tenantId}`,
          );
        }
      }
      data.operatorId = requestedOperatorId ?? null;
    }

    const nextStartedAt =
      data.startedAt !== undefined ? data.startedAt : existing.startedAt;
    const nextFinishedAt =
      data.finishedAt !== undefined ? data.finishedAt : existing.finishedAt;
    const nextOperatorIds =
      requestedOperatorId !== undefined
        ? requestedOperatorId
          ? [requestedOperatorId]
          : []
        : (existing.operators ?? []).map((operator) => operator.id);

    const scheduleChanged =
      data.startedAt !== undefined ||
      data.finishedAt !== undefined ||
      requestedOperatorId !== undefined;

    if (scheduleChanged && nextStartedAt && nextOperatorIds.length > 0) {
      const candidates =
        await this.repository.findScheduleCandidatesForOperators(
          tenantId,
          nextOperatorIds,
          nextStartedAt,
          id,
        );
      const conflict = findOperatorScheduleConflict(
        candidates,
        nextOperatorIds,
        nextStartedAt,
        nextFinishedAt,
      );
      if (conflict) {
        throw new TaskScheduleConflictError(
          'El operario ya tiene otra tarea programada en el mismo horario.',
        );
      }
    }

    return this.repository.updateForTenant(id, tenantId, data);
  }
}
