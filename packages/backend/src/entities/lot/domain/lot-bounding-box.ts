import { InvalidInputError } from './errors';

export class LotBoundingBox {
  private constructor(
    readonly minLng: number,
    readonly minLat: number,
    readonly maxLng: number,
    readonly maxLat: number,
  ) {}

  static fromQuery(value: unknown): LotBoundingBox {
    if (typeof value !== 'string' || value.split(',').length !== 4) {
      throw new InvalidInputError('bbox must contain four comma-separated numbers');
    }

    const parts = value.split(',');
    if (parts.some((part) => part.trim() === '')) {
      throw new InvalidInputError('bbox must contain four finite numbers');
    }
    const numbers = parts.map(Number);
    if (numbers.some((number) => !Number.isFinite(number))) {
      throw new InvalidInputError('bbox must contain four finite numbers');
    }
    const [minLng, minLat, maxLng, maxLat] = numbers;
    if (minLng < -180 || minLng > 180 || maxLng < -180 || maxLng > 180) {
      throw new InvalidInputError('bbox longitude must be between -180 and 180');
    }
    if (minLat < -90 || minLat > 90 || maxLat < -90 || maxLat > 90) {
      throw new InvalidInputError('bbox latitude must be between -90 and 90');
    }
    if (minLng >= maxLng || minLat >= maxLat) {
      throw new InvalidInputError('bbox minimum must be less than maximum');
    }
    return new LotBoundingBox(minLng, minLat, maxLng, maxLat);
  }
}
