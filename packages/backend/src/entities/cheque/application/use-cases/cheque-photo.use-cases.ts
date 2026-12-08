import { ChequePhotoStoragePort, ChequeRepositoryPort } from '../cheque.ports';
import { requiredString } from '../cheque.validation';
import {
  EntityNotFoundError,
  PhotoAlreadyAttachedError,
} from '../../domain/errors';
import {
  parseChequePhoto,
  parseChequePhotoSlot,
} from '../../domain/cheque-photo.rules';

export class AttachChequePhotoUseCase {
  constructor(
    private readonly repository: ChequeRepositoryPort,
    private readonly storage: ChequePhotoStoragePort,
  ) {}

  async execute(
    id: string,
    companyId: string,
    slot: unknown,
    dataUrl: unknown,
  ): Promise<void> {
    const chequeId = requiredString(id, 'id');
    const company = requiredString(companyId, 'companyId');
    const side = parseChequePhotoSlot(slot);
    const row = await this.repository.findByIdForCompany(chequeId, company);
    if (!row) throw new EntityNotFoundError('Cheque not found');
    const existing = await this.repository.findPhotoForCompany(
      chequeId,
      company,
      side,
    );
    if (existing) throw new PhotoAlreadyAttachedError();
    const photo = parseChequePhoto(dataUrl);
    const key = await this.storage.write(photo.bytes);
    try {
      const attached = await this.repository.attachPhotoIfAbsent(
        chequeId,
        company,
        side,
        key,
        photo.mimeType,
      );
      if (!attached) throw new PhotoAlreadyAttachedError();
    } catch (error) {
      await this.storage.remove(key);
      throw error;
    }
  }
}

export class ReadChequePhotoUseCase {
  constructor(
    private readonly repository: ChequeRepositoryPort,
    private readonly storage: ChequePhotoStoragePort,
  ) {}

  async execute(
    id: string,
    companyId: string,
    slot: unknown,
  ): Promise<{ mimeType: string; bytes: Buffer }> {
    const chequeId = requiredString(id, 'id');
    const company = requiredString(companyId, 'companyId');
    const side = parseChequePhotoSlot(slot);
    const photo = await this.repository.findPhotoForCompany(
      chequeId,
      company,
      side,
    );
    if (!photo) throw new EntityNotFoundError('Cheque photo not found');
    return {
      mimeType: photo.mimeType,
      bytes: await this.storage.read(photo.key),
    };
  }
}
