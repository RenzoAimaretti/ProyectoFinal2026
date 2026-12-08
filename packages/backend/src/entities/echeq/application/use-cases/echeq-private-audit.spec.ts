import {
  AttachEcheqPhotoUseCase,
  ReadEcheqPhotoUseCase,
} from './echeq-photo.use-cases';
import { RejectEcheqUseCase } from './reject-echeq.use-case';
import { ConciliateEcheqUseCase } from './conciliate-echeq.use-case';
import { ListEcheqHistoryUseCase } from './list-echeq-history.use-case';
import { EcheqRepositoryPort, EcheqPhotoStoragePort } from '../echeq.ports';
import { EcheqRecord } from '../echeq.types';
import {
  EntityNotFoundError,
  InvalidInputError,
  PhotoAlreadyAttachedError,
} from '../../domain/errors';
import { parseEcheqPhoto } from '../../domain/echeq-photo.rules';

const pdf = `data:application/pdf;base64,${Buffer.from('%PDF-1.7\n%%EOF').toString('base64')}`;
const row = {
  id: 'id',
  companyId: 'firm',
  status: 'PENDIENTE',
  direction: 'RECIBIDO',
} as EcheqRecord;

function fixture() {
  let photo: { key: string; mimeType: string } | null = null;
  let removed = false;
  let failWrite = false;
  const repository = {
    findByIdForCompany: jest.fn((id: string, company: string) =>
      Promise.resolve(id === 'id' && company === 'firm' ? row : null),
    ),
    changeStatus: jest.fn(() => Promise.resolve(row)),
    history: jest.fn(() => Promise.resolve([])),
    findPhotoForCompany: jest.fn(() => Promise.resolve(photo)),
    attachPhotoIfAbsent: jest.fn(
      (_id: string, _company: string, key: string, mimeType: string) => {
        if (failWrite) return Promise.reject(new Error('database error'));
        if (photo) return Promise.resolve(false);
        photo = { key, mimeType };
        return Promise.resolve(true);
      },
    ),
  } as unknown as EcheqRepositoryPort & {
    changeStatus: jest.Mock;
    history: jest.Mock;
  };
  const storage = {
    write: jest.fn(() => Promise.resolve('uuid')),
    read: jest.fn(() => Promise.resolve(Buffer.from('receipt'))),
    remove: jest.fn(() => {
      removed = true;
      return Promise.resolve();
    }),
  } satisfies EcheqPhotoStoragePort;
  return {
    repository,
    storage,
    removed: () => removed,
    fail: () => {
      failWrite = true;
    },
    attach: new AttachEcheqPhotoUseCase(repository, storage),
    read: new ReadEcheqPhotoUseCase(repository, storage),
  };
}

describe('Echeq private receipt and audit', () => {
  it('requires rejection reason and forwards actor and reason to the atomic repository operation', async () => {
    const { repository } = fixture();
    const reject = new RejectEcheqUseCase(repository);
    await expect(reject.execute('firm', 'id', ' ', 'actor')).rejects.toThrow(
      InvalidInputError,
    );
    expect(repository.changeStatus).not.toHaveBeenCalled();
    await reject.execute('firm', 'id', ' reason ', 'actor');
    expect(repository.changeStatus).toHaveBeenCalledWith(
      'id',
      'firm',
      'PENDIENTE',
      'RECHAZADO',
      null,
      'reason',
      'actor',
      'reason',
    );
  });

  it('records a settlement without a rejection reason and guards history by firma', async () => {
    const { repository } = fixture();
    await new ConciliateEcheqUseCase(repository).execute(
      'firm',
      'id',
      'ACREDITADO',
      '2026-11-19',
      'actor',
    );
    expect(repository.changeStatus).toHaveBeenCalledWith(
      'id',
      'firm',
      'PENDIENTE',
      'ACREDITADO',
      new Date('2026-11-19'),
      undefined,
      'actor',
    );
    const history = new ListEcheqHistoryUseCase(repository);
    await expect(history.execute('id', 'other')).rejects.toThrow(
      EntityNotFoundError,
    );
    expect(repository.history).not.toHaveBeenCalled();
    await history.execute('id', 'firm');
    expect(repository.history).toHaveBeenCalledWith('id', 'firm');
  });

  it('accepts signed PDF and images but rejects forged and oversized files', () => {
    expect(parseEcheqPhoto(pdf).mimeType).toBe('application/pdf');
    expect(
      parseEcheqPhoto(
        `data:image/webp;base64,${Buffer.from('RIFF0000WEBP').toString('base64')}`,
      ).mimeType,
    ).toBe('image/webp');
    for (const value of [
      'data:application/pdf;base64,' +
        Buffer.from('%PDF-no end').toString('base64'),
      `data:application/pdf;base64,${Buffer.alloc(6 * 1024 * 1024 + 1).toString('base64')}`,
    ])
      expect(() => parseEcheqPhoto(value)).toThrow(InvalidInputError);
  });

  it('isolates downloads, cleans orphan on failed write and rejects replacement', async () => {
    const { attach, read, storage, removed, fail } = fixture();
    await expect(attach.execute('id', 'other', pdf)).rejects.toThrow(
      EntityNotFoundError,
    );
    await expect(read.execute('id', 'other')).rejects.toThrow(
      EntityNotFoundError,
    );
    expect(storage.write).not.toHaveBeenCalled();
    fail();
    await expect(attach.execute('id', 'firm', pdf)).rejects.toThrow(
      'database error',
    );
    expect(removed()).toBe(true);
  });

  it('attaches exactly once and downloads for the owning firma', async () => {
    const { attach, read, storage } = fixture();
    await attach.execute('id', 'firm', pdf);
    await expect(attach.execute('id', 'firm', pdf)).rejects.toThrow(
      PhotoAlreadyAttachedError,
    );
    expect(storage.write).toHaveBeenCalledTimes(1);
    expect((await read.execute('id', 'firm')).mimeType).toBe('application/pdf');
  });
});
