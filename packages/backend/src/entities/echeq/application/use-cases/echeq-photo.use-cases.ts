import { EcheqPhotoStoragePort, EcheqRepositoryPort } from '../echeq.ports';
import { requiredString } from '../echeq.validation';
import {
  EntityNotFoundError,
  PhotoAlreadyAttachedError,
} from '../../domain/errors';
import { parseEcheqPhoto } from '../../domain/echeq-photo.rules';

export class AttachEcheqPhotoUseCase {
  constructor(
    private readonly repository: EcheqRepositoryPort,
    private readonly storage: EcheqPhotoStoragePort,
  ) {}

  async execute(
    id: string,
    companyId: string,
    dataUrl: unknown,
  ): Promise<void> {
    const echeqId = requiredString(id, 'id');
    const company = requiredString(companyId, 'companyId');
    const row = await this.repository.findByIdForCompany(echeqId, company);
    if (!row) throw new EntityNotFoundError('Echeq not found');
    const existing = await this.repository.findPhotoForCompany(
      echeqId,
      company,
    );
    if (existing) throw new PhotoAlreadyAttachedError();
    const photo = parseEcheqPhoto(dataUrl);
    const key = await this.storage.write(photo.bytes);
    try {
      const attached = await this.repository.attachPhotoIfAbsent(
        echeqId,
        company,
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

export class ReadEcheqPhotoUseCase {
  constructor(
    private readonly repository: EcheqRepositoryPort,
    private readonly storage: EcheqPhotoStoragePort,
  ) {}

  async execute(
    id: string,
    companyId: string,
  ): Promise<{ mimeType: string; bytes: Buffer }> {
    const echeqId = requiredString(id, 'id');
    const company = requiredString(companyId, 'companyId');
    const photo = await this.repository.findPhotoForCompany(echeqId, company);
    if (!photo) throw new EntityNotFoundError('Echeq photo not found');
    return {
      mimeType: photo.mimeType,
      bytes: await this.storage.read(photo.key),
    };
  }
}
