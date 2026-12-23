import { PhotoEntityType } from './photo-entity-type';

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

/**
 * S8.2: a client photo id is unique across every album. Reusing the id of a
 * photo stored for another entity is a conflict, never a replay.
 */
export class PhotoIdConflictError extends Error {
  constructor(readonly photoId: string) {
    super(`La foto ${photoId} ya pertenece a otro registro`);
    this.name = 'PhotoIdConflictError';
  }
}

/**
 * R008: a daily report holds at most five backing photos. The reception of
 * inputs (CUU06/R014) uses the same album limit.
 */
export class PhotoLimitExceededError extends Error {
  constructor(
    readonly entityType: PhotoEntityType,
    readonly entityId: string,
    readonly limit: number,
  ) {
    super(
      `Ya se cargó el máximo de ${limit} fotos (${entityType} ${entityId})`,
    );
    this.name = 'PhotoLimitExceededError';
  }
}
