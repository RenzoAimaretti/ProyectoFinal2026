import { InvalidInputError } from '../domain/errors';

export function assertRequiredString(
  value: unknown,
  fieldName: string,
): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new InvalidInputError(`El campo ${fieldName} es obligatorio`);
  }

  return value.trim();
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validates the optional id a client generates on the device so an offline
 * outbox can retry a create without duplicating it. Absent means the database
 * generates the id; anything else must be a uuid.
 */
export function assertOptionalUuid(
  value: unknown,
  fieldName: string,
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new InvalidInputError(
      `El campo ${fieldName} debe ser un UUID válido`,
    );
  }

  return value;
}

export function assertRequiredDate(value: unknown, fieldName: string): Date {
  const date = toDate(value);

  if (!date || Number.isNaN(date.getTime())) {
    throw new InvalidInputError(`El campo ${fieldName} debe ser una fecha válida`);
  }

  return date;
}

export function assertOptionalNumber(
  value: unknown,
  fieldName: string,
): number | null {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new InvalidInputError(`El campo ${fieldName} debe ser un número`);
  }

  return value;
}

export function assertOptionalString(
  value: unknown,
  fieldName: string,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== 'string') {
    throw new InvalidInputError(`El campo ${fieldName} debe ser un texto`);
  }

  const trimmed = value.trim();

  return trimmed.length === 0 ? null : trimmed;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return value;
  }

  return typeof value === 'string' ? new Date(value) : null;
}
