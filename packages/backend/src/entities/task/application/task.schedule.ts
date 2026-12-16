import { TaskScheduleCandidate } from './task.types';

/**
 * Two tasks overlap when they share the same start instant or their effective
 * intervals intersect. A task without `finishedAt` (or with a finish before its
 * start) is treated as an instant at `startedAt`: it still conflicts with an
 * existing interval that covers that instant.
 */
export function taskSchedulesOverlap(
  startedAt: Date,
  finishedAt: Date | null,
  otherStartedAt: Date,
  otherFinishedAt: Date | null,
): boolean {
  const start = startedAt.getTime();
  const otherStart = otherStartedAt.getTime();

  if (start === otherStart) return true;

  const end =
    finishedAt && finishedAt.getTime() > start ? finishedAt.getTime() : start;
  const otherEnd =
    otherFinishedAt && otherFinishedAt.getTime() > otherStart
      ? otherFinishedAt.getTime()
      : otherStart;

  return start < otherEnd && otherStart < end;
}

/** Returns the conflicting operator/task pair, or null when the schedule is free. */
export function findOperatorScheduleConflict(
  candidates: readonly TaskScheduleCandidate[],
  operatorIds: readonly string[],
  startedAt: Date,
  finishedAt: Date | null,
): { taskId: string; operatorId: string } | null {
  if (operatorIds.length === 0) return null;
  const operatorSet = new Set(operatorIds);

  for (const candidate of candidates) {
    if (!candidate.startedAt) continue;
    if (
      !taskSchedulesOverlap(
        startedAt,
        finishedAt,
        candidate.startedAt,
        candidate.finishedAt,
      )
    ) {
      continue;
    }

    const operator = candidate.operators.find((op) => operatorSet.has(op.id));
    if (operator) {
      return { taskId: candidate.id, operatorId: operator.id };
    }
  }

  return null;
}
