import { InvalidInputError } from './errors';
import { MachineActivityType } from './machine-activity-type';

export type FuelMovement = 'INCOME' | 'CONSUMPTION';

/** Legacy fuel rows have no discriminator and represent an income. */
export function resolveFuelMovement(
  type: MachineActivityType,
  movement: unknown,
): FuelMovement | null {
  if (type !== 'COMBUSTIBLE') {
    if (movement !== undefined && movement !== null) {
      throw new InvalidInputError('El movimiento de combustible solo corresponde a una carga de combustible');
    }
    return null;
  }
  if (movement === undefined || movement === null) return 'INCOME';
  if (movement !== 'INCOME' && movement !== 'CONSUMPTION') {
    throw new InvalidInputError('El movimiento de combustible debe ser INCOME o CONSUMPTION');
  }
  return movement;
}
