import { InvalidInputError, InvalidRelationError } from '../domain/errors';
import {
  assertDistinctItemInputs,
  assertPositiveNumber,
} from '../domain/reception.rules';
import {
  CreateReceptionItemData,
  ReceptionItemValidation,
} from './reception.types';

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
  const date =
    value instanceof Date
      ? value
      : typeof value === 'string'
        ? new Date(value)
        : null;

  if (!date || Number.isNaN(date.getTime())) {
    throw new InvalidInputError(`El campo ${fieldName} debe ser una fecha válida`);
  }

  return date;
}

export type DeclaredReceptionItem = {
  inputId: string;
  quantity: number;
};

/**
 * Validates the declared items of a reception before any port is touched. The
 * unit is not read here because it belongs to the input catalogue.
 */
export function normalizeReceptionItems(
  items: unknown,
): DeclaredReceptionItem[] {
  if (!Array.isArray(items)) {
    throw new InvalidInputError('El campo items debe ser una lista de insumos de la recepción');
  }

  if (items.length === 0) {
    throw new InvalidInputError('Se debe cargar al menos un insumo');
  }

  const normalized = items.map((item, index) => {
    const source =
      item && typeof item === 'object'
        ? (item as Record<string, unknown>)
        : {};

    return {
      inputId: assertRequiredString(source.inputId, `items[${index}].inputId`),
      quantity: assertPositiveNumber(
        source.quantity,
        `items[${index}].quantity`,
      ),
    };
  });

  assertDistinctItemInputs(normalized);

  return normalized;
}

/**
 * Validates the agreed quantities of a reception decision before any port is
 * touched: validation must supply exactly one strictly positive and finite
 * quantity per declared item (R014). Whether the decision covers exactly the
 * items of the stored reception is asserted against that reception by the
 * domain rule, because only the reception knows what was declared.
 */
export function normalizeValidatedItems(
  items: unknown,
): ReceptionItemValidation[] {
  if (!Array.isArray(items)) {
    throw new InvalidInputError(
      'El campo items debe ser una lista de insumos validados',
    );
  }

  if (items.length === 0) {
    throw new InvalidInputError(
      'Se debe validar al menos un insumo de la recepción',
    );
  }

  return items.map((item, index) => {
    const source =
      item && typeof item === 'object'
        ? (item as Record<string, unknown>)
        : {};

    return {
      inputId: assertRequiredString(source.inputId, `items[${index}].inputId`),
      validatedQuantity: assertPositiveNumber(
        source.validatedQuantity,
        `items[${index}].validatedQuantity`,
      ),
    };
  });
}

/**
 * The declared items are persisted with the catalogue unit of each input, so a
 * single `{ clientId, inputId }` stock balance never mixes units. Inputs that
 * are not part of the client tenant catalogue are refused instead of stored.
 */
export function resolveCatalogueUnits(
  items: readonly DeclaredReceptionItem[],
  catalogue: readonly { id: string; unit: string }[],
): CreateReceptionItemData[] {
  const unitsById = new Map(catalogue.map((input) => [input.id, input.unit]));
  const missingInputIds = items
    .map((item) => item.inputId)
    .filter((inputId) => !unitsById.has(inputId));

  if (missingInputIds.length > 0) {
    throw new InvalidRelationError(
      `Hay insumos que no pertenecen a la firma del cliente: ${missingInputIds.join(', ')}`,
    );
  }

  return items.map((item) => ({
    inputId: item.inputId,
    quantity: item.quantity,
    unit: unitsById.get(item.inputId) as string,
  }));
}
