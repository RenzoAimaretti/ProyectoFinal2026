import { EntityNotFoundError, InvalidInputError } from '../../domain/errors';
import { PhotoRepositoryPort, PhotoStoragePort } from '../photo.ports';
import { PhotoRecord } from '../photo.types';
import { ReadEntityPhotoUseCase } from './read-entity-photo.use-case';

const PNG_BYTES = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const KEY = '0b8a4f8e-3c1d-4f7a-9a51-6f2f6f0c1a2b.png';

const record: PhotoRecord = {
  id: 'photo-1',
  entityType: 'RECEPCION',
  entityId: 'reception-1',
  localPath: KEY,
  orderIndex: 0,
  createdAt: new Date('2026-10-01T10:00:00.000Z'),
};

describe('ReadEntityPhotoUseCase (H63)', () => {
  let repository: jest.Mocked<PhotoRepositoryPort>;
  let storage: jest.Mocked<PhotoStoragePort>;
  let useCase: ReadEntityPhotoUseCase;

  beforeEach(() => {
    repository = {
      findById: jest.fn(),
      findByEntity: jest.fn(),
      findInEntity: jest.fn().mockResolvedValue(record),
      deleteFromEntity: jest.fn(),
    };
    storage = {
      store: jest.fn(),
      read: jest.fn().mockResolvedValue(PNG_BYTES),
      remove: jest.fn(),
    };
    useCase = new ReadEntityPhotoUseCase(repository, storage);
  });

  it('reads the bytes of a photo of the album with the type of its extension', async () => {
    await expect(
      useCase.execute('RECEPCION', 'reception-1', 'photo-1'),
    ).resolves.toEqual({ mimeType: 'image/png', bytes: PNG_BYTES });

    expect(repository.findInEntity).toHaveBeenCalledWith(
      'photo-1',
      'RECEPCION',
      'reception-1',
    );
    expect(storage.read).toHaveBeenCalledWith(KEY);
  });

  it('serves a legacy /uploads/receptions file through the same check', async () => {
    repository.findInEntity.mockResolvedValue({
      ...record,
      localPath: `/uploads/receptions/${KEY}`,
    });

    await expect(
      useCase.execute('RECEPCION', 'reception-1', 'photo-1'),
    ).resolves.toEqual({ mimeType: 'image/png', bytes: PNG_BYTES });
  });

  it('does not read a photo that is not in the album', async () => {
    repository.findInEntity.mockResolvedValue(null);

    await expect(
      useCase.execute('RECEPCION', 'reception-1', 'photo-9'),
    ).rejects.toThrow(EntityNotFoundError);
    expect(storage.read).not.toHaveBeenCalled();
  });

  it('reports a missing file as not found', async () => {
    storage.read.mockResolvedValue(null);

    await expect(
      useCase.execute('RECEPCION', 'reception-1', 'photo-1'),
    ).rejects.toThrow(EntityNotFoundError);
  });

  it('refuses a path without an image extension', async () => {
    repository.findInEntity.mockResolvedValue({
      ...record,
      localPath: '/photos/report-1/1.html',
    });

    await expect(
      useCase.execute('RECEPCION', 'reception-1', 'photo-1'),
    ).rejects.toThrow(EntityNotFoundError);
    expect(storage.read).not.toHaveBeenCalled();
  });

  it('refuses a stored file whose bytes are not the image its extension claims', async () => {
    storage.read.mockResolvedValue(Buffer.from('<html>not a png</html>'));

    await expect(
      useCase.execute('RECEPCION', 'reception-1', 'photo-1'),
    ).rejects.toThrow(EntityNotFoundError);
  });

  it('validates its input', async () => {
    await expect(
      useCase.execute('RECEPCION', 'reception-1', ' '),
    ).rejects.toThrow(InvalidInputError);
    await expect(
      useCase.execute('OTRO', 'reception-1', 'photo-1'),
    ).rejects.toThrow(InvalidInputError);
  });
});
