import { LotBoundingBox } from './lot-bounding-box';
import { InvalidInputError } from './errors';

describe('LotBoundingBox', () => {
  it('accepts a valid viewport, including geographic extrema', () => {
    expect(LotBoundingBox.fromQuery('-180,-90,180,90')).toEqual({
      minLng: -180, minLat: -90, maxLng: 180, maxLat: 90,
    });
  });

  it.each([
    [undefined, 'bbox must contain four comma-separated numbers'],
    ['1,2,3', 'bbox must contain four comma-separated numbers'],
    ['1,2,3,4,5', 'bbox must contain four comma-separated numbers'],
    ['1,,3,4', 'bbox must contain four finite numbers'],
    ['1,NaN,3,4', 'bbox must contain four finite numbers'],
    ['1,Infinity,3,4', 'bbox must contain four finite numbers'],
    ['-181,0,1,1', 'bbox longitude must be between -180 and 180'],
    ['0,0,181,1', 'bbox longitude must be between -180 and 180'],
    ['0,-91,1,1', 'bbox latitude must be between -90 and 90'],
    ['0,0,1,91', 'bbox latitude must be between -90 and 90'],
    ['1,0,1,1', 'bbox minimum must be less than maximum'],
    ['0,1,1,0', 'bbox minimum must be less than maximum'],
  ])('rejects %p: %s', (value, message) => {
    expect(() => LotBoundingBox.fromQuery(value)).toThrow(new InvalidInputError(message));
  });
});
