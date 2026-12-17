import {
  InvalidInputError,
  PhotoIdConflictError,
  PhotoLimitExceededError,
} from '../../domain/errors';
import { MAX_PHOTO_BYTES } from '../../domain/photo.rules';
import {
  PhotoAttachmentPort,
  PhotoRepositoryPort,
  PhotoStoragePort,
} from '../photo.ports';
import { PhotoRecord } from '../photo.types';
import { AttachPhotoFromDataUrlUseCase } from './attach-photo-from-data-url.use-case';

const storedRecord: PhotoRecord = {
  id: 'photo-1',
  entityType: 'RECEPCION',
  entityId: 'reception-1',
  localPath: '0b8a4f8e-3c1d-4f7a-9a51-6f2f6f0c1a2b.png',
  orderIndex: 1,
  createdAt: new Date('2026-10-01T10:00:00.000Z'),
};

const PNG_BYTES = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const PNG_DATA_URL = `data:image/png;base64,${PNG_BYTES.toString('base64')}`;

const CLIENT_PHOTO_ID = '7d4c3f2e-1b0a-4c9d-8e7f-6a5b4c3d2e1f';
const NEW_KEY = '0b8a4f8e-3c1d-4f7a-9a51-6f2f6f0c1a2b.png';

function createStorage(): jest.Mocked<PhotoStoragePort> {
  return {
    store: jest.fn(),
    read: jest.fn(),
    remove: jest.fn().mockResolvedValue(undefined),
  };
}

function createRepository(): jest.Mocked<PhotoRepositoryPort> {
  return {
    findById: jest.fn().mockResolvedValue(null),
    findByEntity: jest.fn(),
    findInEntity: jest.fn(),
    deleteFromEntity: jest.fn(),
  };
}

function createAttachment(): jest.Mocked<PhotoAttachmentPort> {
  return { attachWithLimit: jest.fn() };
}

describe('AttachPhotoFromDataUrlUseCase', () => {
  let storage: jest.Mocked<PhotoStoragePort>;
  let attachment: jest.Mocked<PhotoAttachmentPort>;
  let repository: jest.Mocked<PhotoRepositoryPort>;
  let useCase: AttachPhotoFromDataUrlUseCase;

  beforeEach(() => {
    storage = createStorage();
    storage.store.mockResolvedValue('0b8a4f8e-3c1d-4f7a-9a51-6f2f6f0c1a2b.png');
    attachment = createAttachment();
    attachment.attachWithLimit.mockResolvedValue(storedRecord);
    repository = createRepository();
    useCase = new AttachPhotoFromDataUrlUseCase(
      storage,
      attachment,
      repository,
    );
  });

  it('stores the decoded image and then claims the album slot', async () => {
    await expect(
      useCase.execute('RECEPCION', 'reception-1', {
        dataUrl: PNG_DATA_URL,
        orderIndex: 1,
      }),
    ).resolves.toEqual(storedRecord);

    expect(storage.store).toHaveBeenCalledTimes(1);
    const [stored] = storage.store.mock.calls[0];
    expect(stored.extension).toBe('png');
    expect(stored.entityType).toBe('RECEPCION');
    expect(Buffer.from(stored.bytes)).toEqual(PNG_BYTES);
    expect(attachment.attachWithLimit).toHaveBeenCalledWith({
      entityType: 'RECEPCION',
      entityId: 'reception-1',
      localPath: '0b8a4f8e-3c1d-4f7a-9a51-6f2f6f0c1a2b.png',
      orderIndex: 1,
    });
  });

  it('defaults the order index to the schema default', async () => {
    await useCase.execute('RECEPCION', 'reception-1', {
      dataUrl: PNG_DATA_URL,
    });

    expect(attachment.attachWithLimit).toHaveBeenCalledWith(
      expect.objectContaining({ orderIndex: 0 }),
    );
  });

  it('rejects an unsupported mime type before writing anything', async () => {
    await expect(
      useCase.execute('RECEPCION', 'reception-1', {
        dataUrl: 'data:image/gif;base64,AA==',
      }),
    ).rejects.toThrow(InvalidInputError);

    expect(storage.store).not.toHaveBeenCalled();
    expect(attachment.attachWithLimit).not.toHaveBeenCalled();
  });

  it('rejects a non-image body labelled image/png before writing anything (H63)', async () => {
    const disguised = `data:image/png;base64,${Buffer.from(
      '<script>alert(1)</script>',
    ).toString('base64')}`;

    await expect(
      useCase.execute('RECEPCION', 'reception-1', { dataUrl: disguised }),
    ).rejects.toThrow(InvalidInputError);

    expect(storage.store).not.toHaveBeenCalled();
    expect(attachment.attachWithLimit).not.toHaveBeenCalled();
  });

  it('rejects a payload above the decoded size limit before writing anything', async () => {
    const oversized = `data:image/png;base64,${Buffer.alloc(
      MAX_PHOTO_BYTES + 1,
    ).toString('base64')}`;

    await expect(
      useCase.execute('RECEPCION', 'reception-1', { dataUrl: oversized }),
    ).rejects.toThrow(InvalidInputError);

    expect(storage.store).not.toHaveBeenCalled();
  });

  it('rejects an entity type the schema does not support', async () => {
    await expect(
      useCase.execute('DAILY_REPORT', 'reception-1', {
        dataUrl: PNG_DATA_URL,
      }),
    ).rejects.toThrow(InvalidInputError);

    expect(storage.store).not.toHaveBeenCalled();
  });

  it('propagates the album limit of the attachment capability', async () => {
    attachment.attachWithLimit.mockRejectedValue(
      new PhotoLimitExceededError('RECEPCION', 'reception-1', 5),
    );

    await expect(
      useCase.execute('RECEPCION', 'reception-1', { dataUrl: PNG_DATA_URL }),
    ).rejects.toBeInstanceOf(PhotoLimitExceededError);

    expect(storage.store).toHaveBeenCalledTimes(1);
  });

  it('removes the stored file when the album limit rejects the photo', async () => {
    attachment.attachWithLimit.mockRejectedValue(
      new PhotoLimitExceededError('RECEPCION', 'reception-1', 5),
    );

    await expect(
      useCase.execute('RECEPCION', 'reception-1', { dataUrl: PNG_DATA_URL }),
    ).rejects.toBeInstanceOf(PhotoLimitExceededError);

    expect(storage.remove).toHaveBeenCalledWith(NEW_KEY);
  });

  it('removes the stored file when any later step fails, and keeps the original error', async () => {
    const failure = new Error('database down');
    attachment.attachWithLimit.mockRejectedValue(failure);
    storage.remove.mockRejectedValue(new Error('disk busy'));

    await expect(
      useCase.execute('RECEPCION', 'reception-1', { dataUrl: PNG_DATA_URL }),
    ).rejects.toBe(failure);

    expect(storage.remove).toHaveBeenCalledWith(NEW_KEY);
  });

  it('never looks a photo up when the client sends no id', async () => {
    await useCase.execute('RECEPCION', 'reception-1', {
      dataUrl: PNG_DATA_URL,
    });

    expect(repository.findById).not.toHaveBeenCalled();
    expect(attachment.attachWithLimit.mock.calls[0][0]).not.toHaveProperty(
      'id',
    );
    expect(storage.remove).not.toHaveBeenCalled();
  });

  describe('with a client photo id (S8.2)', () => {
    it('stores a new photo under the client id', async () => {
      await useCase.execute('RECEPCION', 'reception-1', {
        id: CLIENT_PHOTO_ID,
        dataUrl: PNG_DATA_URL,
      });

      expect(repository.findById).toHaveBeenCalledWith(CLIENT_PHOTO_ID);
      expect(attachment.attachWithLimit).toHaveBeenCalledWith({
        id: CLIENT_PHOTO_ID,
        entityType: 'RECEPCION',
        entityId: 'reception-1',
        localPath: NEW_KEY,
        orderIndex: 0,
      });
    });

    it('returns the photo already stored for the same entity without writing anything', async () => {
      const existing = { ...storedRecord, id: CLIENT_PHOTO_ID };
      repository.findById.mockResolvedValue(existing);

      await expect(
        useCase.execute('RECEPCION', 'reception-1', {
          id: CLIENT_PHOTO_ID,
          dataUrl: PNG_DATA_URL,
        }),
      ).resolves.toEqual(existing);

      expect(storage.store).not.toHaveBeenCalled();
      expect(attachment.attachWithLimit).not.toHaveBeenCalled();
    });

    it('rejects an id already used by another entity without writing anything', async () => {
      repository.findById.mockResolvedValue({
        ...storedRecord,
        id: CLIENT_PHOTO_ID,
        entityId: 'reception-2',
      });

      await expect(
        useCase.execute('RECEPCION', 'reception-1', {
          id: CLIENT_PHOTO_ID,
          dataUrl: PNG_DATA_URL,
        }),
      ).rejects.toBeInstanceOf(PhotoIdConflictError);

      expect(storage.store).not.toHaveBeenCalled();
      expect(attachment.attachWithLimit).not.toHaveBeenCalled();
    });

    it('rejects an id used by another entity type with the same entity id', async () => {
      repository.findById.mockResolvedValue({
        ...storedRecord,
        id: CLIENT_PHOTO_ID,
        entityType: 'PARTE_DIARIO',
      });

      await expect(
        useCase.execute('RECEPCION', 'reception-1', {
          id: CLIENT_PHOTO_ID,
          dataUrl: PNG_DATA_URL,
        }),
      ).rejects.toBeInstanceOf(PhotoIdConflictError);
    });

    it.each([
      ['a non-UUID text', 'photo-1'],
      ['an empty text', ''],
      ['a number', 42],
      ['null', null],
    ])('rejects %s as id before reading or writing anything', async (_label, id) => {
      await expect(
        useCase.execute('RECEPCION', 'reception-1', {
          id: id as string,
          dataUrl: PNG_DATA_URL,
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);

      expect(repository.findById).not.toHaveBeenCalled();
      expect(storage.store).not.toHaveBeenCalled();
    });

    it('removes its own file when a concurrent upload of the same id won the insert', async () => {
      const winner = {
        ...storedRecord,
        id: CLIENT_PHOTO_ID,
        localPath: 'ffffffff-3c1d-4f7a-9a51-6f2f6f0c1a2b.png',
      };
      attachment.attachWithLimit.mockResolvedValue(winner);

      await expect(
        useCase.execute('RECEPCION', 'reception-1', {
          id: CLIENT_PHOTO_ID,
          dataUrl: PNG_DATA_URL,
        }),
      ).resolves.toEqual(winner);

      expect(storage.remove).toHaveBeenCalledWith(NEW_KEY);
    });
  });
});
