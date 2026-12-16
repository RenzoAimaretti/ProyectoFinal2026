import { Injectable } from '@nestjs/common';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { TaskInUseError } from '../../domain/errors';
import {
  CreateTaskData,
  TaskOutput,
  TaskReadOutput,
  TaskScheduleCandidate,
  TaskWithOperatorsRecord,
  UpdateTaskData,
} from '../../application/task.types';
import { TaskRepositoryPort } from '../../application/task.ports';
import { TASK_READ_INCLUDE, toTaskReadOutput } from './task.mapper';

@Injectable()
export class PrismaTaskRepository implements TaskRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async findAllByTenantId(tenantId: string): Promise<TaskReadOutput[]> {
    const tasks = await this.prisma.task.findMany({
      where: { lot: { farm: { client: { tenantId } } } },
      include: TASK_READ_INCLUDE,
    });

    return tasks.map((task) => toTaskReadOutput(task));
  }

  async findByIdForTenant(id: string, tenantId: string): Promise<TaskReadOutput | null> {
    const task = await this.prisma.task.findFirst({
      where: { id, lot: { farm: { client: { tenantId } } } },
      include: TASK_READ_INCLUDE,
    });

    return task ? toTaskReadOutput(task) : null;
  }

  findByIdWithOperatorsForTenant(
    id: string,
    tenantId: string,
  ): Promise<TaskWithOperatorsRecord | null> {
    return this.prisma.task.findFirst({
      where: { id, lot: { farm: { client: { tenantId } } } },
      include: { operators: { select: { id: true } } },
    });
  }

  create(data: CreateTaskData): Promise<TaskOutput> {
    return this.prisma.task.create({
      data: {
        lotId: data.lotId,
        laborTypeId: data.laborTypeId,
        startedAt: data.startedAt,
        ...(data.prescriptionStatus !== undefined
          ? { prescriptionStatus: data.prescriptionStatus }
          : {}),
        ...(data.sourceRecipeId !== undefined
          ? { sourceRecipeId: data.sourceRecipeId }
          : {}),
        ...(data.operatorId !== undefined
          ? { operators: { connect: { id: data.operatorId } } }
          : {}),
      },
    });
  }

  async updateForTenant(id: string, tenantId: string, data: UpdateTaskData): Promise<TaskOutput> {
    const task = await this.prisma.task.findFirst({
      where: { id, lot: { farm: { client: { tenantId } } } },
      select: { id: true },
    });

    if (!task) {
      throw new Error(`Task with id ${id} not found for tenant ${tenantId}`);
    }

    return this.prisma.task.update({
      where: { id: task.id },
      data: {
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.startedAt !== undefined ? { startedAt: data.startedAt } : {}),
        ...(data.finishedAt !== undefined ? { finishedAt: data.finishedAt } : {}),
        ...(data.lotId !== undefined ? { lotId: data.lotId } : {}),
        ...(data.laborTypeId !== undefined ? { laborTypeId: data.laborTypeId } : {}),
        ...(data.prescriptionStatus !== undefined
          ? { prescriptionStatus: data.prescriptionStatus }
          : {}),
        ...(data.operatorId !== undefined
          ? {
              operators:
                data.operatorId === null
                  ? { set: [] }
                  : { set: [{ id: data.operatorId }] },
            }
          : {}),
      },
    });
  }

  async addOperatorForTenant(taskId: string, tenantId: string, operatorId: string): Promise<void> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, lot: { farm: { client: { tenantId } } } },
      select: { id: true },
    });

    if (!task) {
      throw new Error(`Task with id ${taskId} not found for tenant ${tenantId}`);
    }

    await this.prisma.task.update({
      where: { id: task.id },
      data: { operators: { connect: { id: operatorId } } },
    });
  }

  async removeOperatorForTenant(
    taskId: string,
    tenantId: string,
    operatorId: string,
  ): Promise<void> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, lot: { farm: { client: { tenantId } } } },
      select: { id: true },
    });

    if (!task) {
      throw new Error(`Task with id ${taskId} not found for tenant ${tenantId}`);
    }

    await this.prisma.task.update({
      where: { id: task.id },
      data: { operators: { disconnect: { id: operatorId } } },
    });
  }

  async deleteForTenant(id: string, tenantId: string): Promise<void> {
    const task = await this.prisma.task.findFirst({
      where: { id, lot: { farm: { client: { tenantId } } } },
      select: { id: true },
    });

    if (!task) {
      throw new Error(`Task with id ${id} not found for tenant ${tenantId}`);
    }

    try {
      await this.prisma.task.delete({ where: { id: task.id } });
    } catch (error) {
      const code =
        error instanceof PrismaClientKnownRequestError
          ? error.code
          : (error as { code?: string } | null)?.code;
      if (code === 'P2003') {
        throw new TaskInUseError(
          'No se puede eliminar la tarea porque tiene partes diarios o usos de maquinaria asociados.',
        );
      }
      throw error;
    }
  }

  async findScheduleCandidatesForOperators(
    tenantId: string,
    operatorIds: string[],
    startedAt: Date,
    excludeTaskId?: string,
  ): Promise<TaskScheduleCandidate[]> {
    if (operatorIds.length === 0) return [];

    const windowMs = 24 * 60 * 60 * 1000;
    const rows = await this.prisma.task.findMany({
      where: {
        lot: { farm: { client: { tenantId } } },
        deleted: false,
        status: { not: 'CANCELADA' },
        operators: { some: { id: { in: operatorIds } } },
        startedAt: {
          gte: new Date(startedAt.getTime() - windowMs),
          lte: new Date(startedAt.getTime() + windowMs),
        },
        ...(excludeTaskId ? { id: { not: excludeTaskId } } : {}),
      },
      select: {
        id: true,
        startedAt: true,
        finishedAt: true,
        operators: { select: { id: true } },
      },
    });

    return rows;
  }
}
