import { ChangeChequeStatusUseCase } from './change-cheque-status.use-case';
import {
  AttachChequePhotoUseCase,
  ReadChequePhotoUseCase,
} from './cheque-photo.use-cases';
import { ListChequeHistoryUseCase } from './list-cheque-history.use-case';
import { ChequeRepositoryPort, ChequePhotoStoragePort } from '../cheque.ports';
import { ChequeRecord } from '../cheque.types';
import {
  EntityNotFoundError,
  InvalidInputError,
  PhotoAlreadyAttachedError,
} from '../../domain/errors';
import { parseChequePhoto } from '../../domain/cheque-photo.rules';

const png = `data:image/png,unused`;
const validPng = `data:image/png;base64,${Buffer.from('89504e470d0a1a0a', 'hex').toString('base64')}`;
const row = {
  id: 'id',
  companyId: 'firm',
  status: 'EN_CARTERA',
} as ChequeRecord;

function fixture() {
  const photos: Partial<
    Record<'front' | 'back', { key: string; mimeType: string }>
  > = {};
  let deleted = false;
  let failWrite = false;
  const writes: unknown[][] = [];
  const repository = {
    findByIdForCompany: jest.fn((id: string, company: string) =>
      Promise.resolve(id === 'id' && company === 'firm' ? row : null),
    ),
    changeStatus: jest.fn((...args: unknown[]) => {
      writes.push(args);
      return Promise.resolve(row);
    }),
    history: jest.fn(() => Promise.resolve([{ id: 'event' }])),
    findPhotoForCompany: jest.fn(
      (_id: string, _company: string, slot: 'front' | 'back') =>
        Promise.resolve(photos[slot] ?? null),
    ),
    attachPhotoIfAbsent: jest.fn(
      (
        _id: string,
        _company: string,
        slot: 'front' | 'back',
        key: string,
        mimeType: string,
      ) => {
        if (failWrite) return Promise.reject(new Error('database error'));
        if (photos[slot]) return Promise.resolve(false);
        photos[slot] = { key, mimeType };
        return Promise.resolve(true);
      },
    ),
  } as unknown as ChequeRepositoryPort & {
    findByIdForCompany: jest.Mock;
    changeStatus: jest.Mock;
    history: jest.Mock;
  };
  const storage = {
    write: jest.fn(() => Promise.resolve('uuid')),
    read: jest.fn(() => Promise.resolve(Buffer.from('photo'))),
    remove: jest.fn(() => {
      deleted = true;
      return Promise.resolve();
    }),
  } satisfies ChequePhotoStoragePort;
  return {
    repository,
    storage,
    writes,
    deleted: () => deleted,
    fail: () => {
      failWrite = true;
    },
    attach: new AttachChequePhotoUseCase(repository, storage),
    read: new ReadChequePhotoUseCase(repository, storage),
  };
}

describe('Cheque private photos and status history', () => {
  it('requires a rejection reason before writing and forwards the authenticated actor', async () => {
    const { repository, writes } = fixture();
    const change = new ChangeChequeStatusUseCase(repository);
    await expect(
      change.execute('firm', 'id', 'RECHAZADO', 'actor', '  '),
    ).rejects.toThrow(InvalidInputError);
    expect(writes).toHaveLength(0);
    await change.execute('firm', 'id', 'RECHAZADO', 'actor', ' bad signature ');
    expect(writes[0]).toEqual([
      'id',
      'firm',
      'EN_CARTERA',
      'RECHAZADO',
      'actor',
      'bad signature',
    ]);
  });

  it('checks ownership before exposing history and sorts at the repository boundary', async () => {
    const { repository } = fixture();
    const useCase = new ListChequeHistoryUseCase(repository);
    await expect(useCase.execute('id', 'other')).rejects.toThrow(
      EntityNotFoundError,
    );
    expect(repository.history).not.toHaveBeenCalled();
    await useCase.execute('id', 'firm');
    expect(repository.history).toHaveBeenCalledWith('id', 'firm');
  });

  it('accepts signature-matched images only, not MIME claims or PDF', () => {
    expect(parseChequePhoto(validPng).mimeType).toBe('image/png');
    for (const value of [
      png,
      'data:image/jpeg;base64,' + Buffer.from('not jpeg').toString('base64'),
      'data:image/jpeg;base64,' +
        Buffer.from('ffd8ffe00010ffd90011', 'hex').toString('base64'),
      'data:application/pdf;base64,' +
        Buffer.from('%PDF-abc%%EOF').toString('base64'),
      `data:image/png;base64,${Buffer.alloc(6 * 1024 * 1024 + 1).toString('base64')}`,
    ]) {
      expect(() => parseChequePhoto(value)).toThrow(InvalidInputError);
    }
  });

  it('prevents replacement, isolates firma and removes orphan on failed database write', async () => {
    const { attach, read, storage, fail, deleted } = fixture();
    await expect(
      attach.execute('id', 'other', 'front', validPng),
    ).rejects.toThrow(EntityNotFoundError);
    await expect(read.execute('id', 'other', 'front')).rejects.toThrow(
      EntityNotFoundError,
    );
    expect(storage.write).not.toHaveBeenCalled();
    fail();
    await expect(
      attach.execute('id', 'firm', 'front', validPng),
    ).rejects.toThrow('database error');
    expect(deleted()).toBe(true);
  });

  it('attaches once and allows its owner to read only a populated slot', async () => {
    const { attach, read, storage } = fixture();
    await attach.execute('id', 'firm', 'front', validPng);
    await expect(
      attach.execute('id', 'firm', 'front', validPng),
    ).rejects.toThrow(PhotoAlreadyAttachedError);
    expect(storage.write).toHaveBeenCalledTimes(1);
    expect((await read.execute('id', 'firm', 'front')).mimeType).toBe(
      'image/png',
    );
    await expect(read.execute('id', 'firm', 'back')).rejects.toThrow(
      EntityNotFoundError,
    );
  });
});
