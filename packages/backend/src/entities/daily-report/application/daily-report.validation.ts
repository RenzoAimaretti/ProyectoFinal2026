import { InvalidInputError } from '../domain/errors';
import {
  assertDistinctItemInputs,
  assertPositiveNumber,
} from '../domain/daily-report.rules';
import { CreateDailyReportItemData } from './daily-report.types';

export function assertRequiredString(
  value: unknown,
  fieldName: string,
): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new InvalidInputError(`El campo ${fieldName} es obligatorio`);
  }

  return value.trim();
}

export function assertRequiredDate(value: unknown, fieldName: string): Date {
  const date = toDate(value);

  if (!date || Number.isNaN(date.getTime())) {
    throw new InvalidInputError(`El campo ${fieldName} debe ser una fecha válida`);
  }

  return date;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return value;
  }

  return typeof value === 'string' ? new Date(value) : null;
}

export function normalizeOptionalText(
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
  if (trimmed.length === 0) {
    return null;
  }

  if (trimmed.length > 80) {
    throw new InvalidInputError(`El campo ${fieldName} no puede superar los 80 caracteres`);
  }

  return trimmed;
}

export function normalizeOptionalHarvestedKg(value: unknown): number | null {
  if (value === undefined || value === null) {
    return null;
  }

  return assertPositiveNumber(value, 'harvestedKg');
}

/**
 * Validates the consumption items of the report and resolves them to the
 * persisted shape before the aggregate write.
 */
export function normalizeDailyReportItems(
  items: unknown,
  options?: { allowEmpty?: boolean },
): CreateDailyReportItemData[] {
  if (!Array.isArray(items)) {
    throw new InvalidInputError('El campo items debe ser una lista de insumos del parte');
  }

  if (!options?.allowEmpty && items.length === 0) {
    throw new InvalidInputError('Se debe cargar al menos un insumo');
  }

  const normalized = items.map((item, index) => {
    const source =
      item && typeof item === 'object'
        ? (item as Record<string, unknown>)
        : {};

    return {
      inputId: assertRequiredString(
        source.inputId,
        `items[${index}].inputId`,
      ),
      quantity: assertPositiveNumber(
        source.quantity,
        `items[${index}].quantity`,
      ),
      unit: assertRequiredString(source.unit, `items[${index}].unit`),
    };
  });

  assertDistinctItemInputs(normalized);

  return normalized;
}
