export class InvalidInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidInputError';
  }
}

export class EntityNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EntityNotFoundError';
  }
}

export class DuplicateEntityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DuplicateEntityError';
  }
}

export class InvalidRelationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidRelationError';
  }
}

export class TaskScheduleConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TaskScheduleConflictError';
  }
}

export class TaskInUseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TaskInUseError';
  }
}
