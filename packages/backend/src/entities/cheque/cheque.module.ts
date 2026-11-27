import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { ChequeController } from './adapters/inbound/cheque.controller';
import { PrismaChequeRepository } from './adapters/outbound/prisma-cheque.repository';
import { PrismaChequePaymentReader } from './adapters/outbound/prisma-cheque-payment-reader';
import { PrivateChequePhotoStorage } from './adapters/outbound/private-cheque-photo.storage';
import {
  CHEQUE_PAYMENT_READER,
  CHEQUE_REPOSITORY,
  CHEQUE_PHOTO_STORAGE,
  ChequePhotoStoragePort,
  ChequePaymentReaderPort,
  ChequeRepositoryPort,
} from './application/cheque.ports';
import { ChangeChequeStatusUseCase } from './application/use-cases/change-cheque-status.use-case';
import { CreateChequeUseCase } from './application/use-cases/create-cheque.use-case';
import { SetChequePaymentUseCase } from './application/use-cases/set-cheque-payment.use-case';
import { FindChequeUseCase } from './application/use-cases/find-cheque.use-case';
import { ListChequesUseCase } from './application/use-cases/list-cheques.use-case';
import { ListChequeHistoryUseCase } from './application/use-cases/list-cheque-history.use-case';
import {
  AttachChequePhotoUseCase,
  ReadChequePhotoUseCase,
} from './application/use-cases/cheque-photo.use-cases';

@Module({
  imports: [PrismaModule],
  controllers: [ChequeController],
  providers: [
    PrismaChequeRepository,
    PrismaChequePaymentReader,
    PrivateChequePhotoStorage,
    { provide: CHEQUE_PHOTO_STORAGE, useExisting: PrivateChequePhotoStorage },
    { provide: CHEQUE_REPOSITORY, useExisting: PrismaChequeRepository },
    { provide: CHEQUE_PAYMENT_READER, useExisting: PrismaChequePaymentReader },
    {
      provide: CreateChequeUseCase,
      useFactory: (
        repository: ChequeRepositoryPort,
        payments: ChequePaymentReaderPort,
      ) => new CreateChequeUseCase(repository, payments),
      inject: [CHEQUE_REPOSITORY, CHEQUE_PAYMENT_READER],
    },
    {
      provide: SetChequePaymentUseCase,
      useFactory: (
        repository: ChequeRepositoryPort,
        payments: ChequePaymentReaderPort,
      ) => new SetChequePaymentUseCase(repository, payments),
      inject: [CHEQUE_REPOSITORY, CHEQUE_PAYMENT_READER],
    },
    {
      provide: FindChequeUseCase,
      useFactory: (repository: ChequeRepositoryPort) =>
        new FindChequeUseCase(repository),
      inject: [CHEQUE_REPOSITORY],
    },
    {
      provide: ListChequesUseCase,
      useFactory: (repository: ChequeRepositoryPort) =>
        new ListChequesUseCase(repository),
      inject: [CHEQUE_REPOSITORY],
    },
    {
      provide: ListChequeHistoryUseCase,
      useFactory: (repository: ChequeRepositoryPort) =>
        new ListChequeHistoryUseCase(repository),
      inject: [CHEQUE_REPOSITORY],
    },
    {
      provide: AttachChequePhotoUseCase,
      useFactory: (
        repository: ChequeRepositoryPort,
        storage: ChequePhotoStoragePort,
      ) => new AttachChequePhotoUseCase(repository, storage),
      inject: [CHEQUE_REPOSITORY, CHEQUE_PHOTO_STORAGE],
    },
    {
      provide: ReadChequePhotoUseCase,
      useFactory: (
        repository: ChequeRepositoryPort,
        storage: ChequePhotoStoragePort,
      ) => new ReadChequePhotoUseCase(repository, storage),
      inject: [CHEQUE_REPOSITORY, CHEQUE_PHOTO_STORAGE],
    },
    {
      provide: ChangeChequeStatusUseCase,
      useFactory: (repository: ChequeRepositoryPort) =>
        new ChangeChequeStatusUseCase(repository),
      inject: [CHEQUE_REPOSITORY],
    },
  ],
})
export class ChequeModule {}
