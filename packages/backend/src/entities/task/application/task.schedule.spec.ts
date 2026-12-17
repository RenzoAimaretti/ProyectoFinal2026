import { findOperatorScheduleConflict, taskSchedulesOverlap } from './task.schedule';

describe('task schedule overlap', () => {
  const date = (iso: string) => new Date(iso);

  it('treats the same start instant as a conflict even without duration', () => {
    expect(
      taskSchedulesOverlap(
        date('2026-01-10T09:00:00.000Z'),
        null,
        date('2026-01-10T09:00:00.000Z'),
        null,
      ),
    ).toBe(true);
  });

  it('does not conflict when both tasks are different instants without duration', () => {
    expect(
      taskSchedulesOverlap(
        date('2026-01-10T09:00:00.000Z'),
        null,
        date('2026-01-10T09:30:00.000Z'),
        null,
      ),
    ).toBe(false);
  });

  it('conflicts when a task starts inside another task interval', () => {
    expect(
      taskSchedulesOverlap(
        date('2026-01-10T10:00:00.000Z'),
        null,
        date('2026-01-10T09:00:00.000Z'),
        date('2026-01-10T12:00:00.000Z'),
      ),
    ).toBe(true);
  });

  it('returns the conflicting operator and task', () => {
    const conflict = findOperatorScheduleConflict(
      [
        {
          id: 'task-2',
          startedAt: date('2026-01-10T09:00:00.000Z'),
          finishedAt: date('2026-01-10T12:00:00.000Z'),
          operators: [{ id: 'op-1' }],
        },
      ],
      ['op-1'],
      date('2026-01-10T11:00:00.000Z'),
      null,
    );

    expect(conflict).toEqual({ taskId: 'task-2', operatorId: 'op-1' });
  });

  it('ignores tasks of other operators', () => {
    const conflict = findOperatorScheduleConflict(
      [
        {
          id: 'task-2',
          startedAt: date('2026-01-10T09:00:00.000Z'),
          finishedAt: null,
          operators: [{ id: 'op-2' }],
        },
      ],
      ['op-1'],
      date('2026-01-10T09:00:00.000Z'),
      null,
    );

    expect(conflict).toBeNull();
  });
});
