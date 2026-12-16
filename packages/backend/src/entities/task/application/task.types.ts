export const TASK_STATUS_VALUES = [
  'PENDIENTE',
  'EN_PROGRESO',
  'FINALIZADA',
  'CANCELADA',
] as const;

export type TaskStatusValue = (typeof TASK_STATUS_VALUES)[number];

export const USER_ROLE_VALUES = [
  'ADMIN',
  'OPERARIO',
  'SUPERVISOR',
  'PRODUCTOR',
  'CONTRATISTA',
  'VETERINARIO',
  'INGENIERO',
] as const;

export type UserRoleValue = (typeof USER_ROLE_VALUES)[number];

export const PRESCRIPTION_STATUS_VALUES = [
  'NO_REQUIERE',
  'SIN_RECETA',
  'CON_RECETA',
] as const;

export type PrescriptionStatusValue =
  (typeof PRESCRIPTION_STATUS_VALUES)[number];

export type TaskRecord = {
  id: string;
  lotId: string;
  laborTypeId: string;
  status: TaskStatusValue;
  startedAt: Date | null;
  finishedAt: Date | null;
  updatedTaskAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
  deleted: boolean;
  /** Optional original recipe for tasks created from a double-hit alert. */
  sourceRecipeId?: string | null;
};

export type TaskOperatorRecord = {
  id: string;
};

export type TaskOperatorSummary = {
  id: string;
  name: string;
};

export type TaskWithOperatorsRecord = TaskRecord & {
  operators: TaskOperatorRecord[];
};

/**
 * Additive read enrichment returned by the list and single-task reads. Every
 * new field is optional so existing consumers keep working unchanged; the
 * mapper resolves `farmName` through `lot -> farm` and the operator display
 * name as `username ?? email`.
 */
export type TaskReadOutput = TaskRecord & {
  lotName?: string;
  farmName?: string;
  laborTypeName?: string;
  operators?: TaskOperatorSummary[];
  /**
   * Additive read field: whether the task still needs a phytosanitary
   * prescription (`SIN_RECETA`), already has one (`CON_RECETA`) or never needed
   * one (`NO_REQUIERE`). Optional so existing consumers keep working unchanged.
   */
  prescriptionStatus?: PrescriptionStatusValue;
};

export type CreateTaskInput = {
  lotId: string;
  laborTypeId: string;
  startedAt: string;
  sourceRecipeId?: string;
  /** Optional operator assigned atomically when the task is created. */
  operatorId?: string;
};

export type UpdateTaskInput = {
  status?: TaskStatusValue;
  startedAt?: string;
  finishedAt?: string;
  lotId?: string;
  laborTypeId?: string;
  /** `null` clears the operator; a string replaces it with that operator. */
  operatorId?: string | null;
};

export type CreateTaskData = {
  lotId: string;
  laborTypeId: string;
  startedAt: Date;
  /**
   * Additive: preset by the creation rule from `LaborType.requiresPrescription`.
   * When omitted the model default (`NO_REQUIERE`) applies.
   */
  prescriptionStatus?: PrescriptionStatusValue;
  /** Original recipe that triggered this re-application task, when any. */
  sourceRecipeId?: string;
  /** Operator connected atomically on create, when the caller sent one. */
  operatorId?: string;
};

export type UpdateTaskData = {
  status?: TaskStatusValue;
  startedAt?: Date;
  finishedAt?: Date;
  lotId?: string;
  laborTypeId?: string;
  prescriptionStatus?: PrescriptionStatusValue;
  operatorId?: string | null;
};

/** Minimal task facts needed to detect overlapping schedules for operators. */
export type TaskScheduleCandidate = {
  id: string;
  startedAt: Date | null;
  finishedAt: Date | null;
  operators: { id: string }[];
};

export type TaskOutput = TaskRecord;

export type AddTaskOperatorOutput = {
  message: string;
};

export type RemoveTaskOperatorOutput = {
  message: string;
};
