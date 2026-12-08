import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { EcheqController } from './adapters/inbound/echeq.controller';
import { PrismaEcheqRepository } from './adapters/outbound/prisma-echeq.repository';
import { PrismaEcheqPaymentReader } from './adapters/outbound/prisma-echeq-payment-reader';
import { PrismaEcheqOutgoingPaymentReader } from './adapters/outbound/prisma-echeq-outgoing-payment-reader';
import { EcheqSystemClock } from './adapters/outbound/system-clock';
import { PrivateEcheqPhotoStorage } from './adapters/outbound/private-echeq-photo.storage';
import {
  ECHEQ_CLOCK,
  ECHEQ_REPOSITORY,
  ECHEQ_PAYMENT_READER,
  ECHEQ_OUTGOING_PAYMENT_READER,
  EcheqOutgoingPaymentReaderPort,
  EcheqClockPort,
  EcheqPaymentReaderPort,
  EcheqRepositoryPort,
  ECHEQ_PHOTO_STORAGE,
  EcheqPhotoStoragePort,
} from './application/echeq.ports';
import { ConciliateEcheqUseCase } from './application/use-cases/conciliate-echeq.use-case';
import { CreateEcheqUseCase } from './application/use-cases/create-echeq.use-case';
import { SetEcheqPaymentUseCase } from './application/use-cases/set-echeq-payment.use-case';
import { SetEcheqOutgoingPaymentUseCase } from './application/use-cases/set-echeq-outgoing-payment.use-case';
import { FindEcheqUseCase } from './application/use-cases/find-echeq.use-case';
import { ListEcheqsUseCase } from './application/use-cases/list-echeqs.use-case';
import { ListPendingEcheqsUseCase } from './application/use-cases/list-pending-echeqs.use-case';
import { RejectEcheqUseCase } from './application/use-cases/reject-echeq.use-case';
import { ListEcheqHistoryUseCase } from './application/use-cases/list-echeq-history.use-case';
import {
  AttachEcheqPhotoUseCase,
  ReadEcheqPhotoUseCase,
} from './application/use-cases/echeq-photo.use-cases';

@Module({
  imports: [PrismaModule],
  controllers: [EcheqController],
  providers: [
    PrismaEcheqRepository,
    PrismaEcheqPaymentReader,
    PrismaEcheqOutgoingPaymentReader,
    EcheqSystemClock,
    PrivateEcheqPhotoStorage,
    { provide: ECHEQ_PHOTO_STORAGE, useExisting: PrivateEcheqPhotoStorage },
    { provide: ECHEQ_REPOSITORY, useExisting: PrismaEcheqRepository },
    { provide: ECHEQ_PAYMENT_READER, useExisting: PrismaEcheqPaymentReader },
    {
      provide: ECHEQ_OUTGOING_PAYMENT_READER,
      useExisting: PrismaEcheqOutgoingPaymentReader,
    },
    {
      provide: SetEcheqOutgoingPaymentUseCase,
      useFactory: (
        repository: EcheqRepositoryPort,
        payments: EcheqOutgoingPaymentReaderPort,
      ) => new SetEcheqOutgoingPaymentUseCase(repository, payments),
      inject: [ECHEQ_REPOSITORY, ECHEQ_OUTGOING_PAYMENT_READER],
    },
    { provide: ECHEQ_CLOCK, useExisting: EcheqSystemClock },
    {
      provide: CreateEcheqUseCase,
      useFactory: (
        repository: EcheqRepositoryPort,
        payments: EcheqPaymentReaderPort,
      ) => new CreateEcheqUseCase(repository, payments),
      inject: [ECHEQ_REPOSITORY, ECHEQ_PAYMENT_READER],
    },
    {
      provide: SetEcheqPaymentUseCase,
      useFactory: (
        repository: EcheqRepositoryPort,
        payments: EcheqPaymentReaderPort,
      ) => new SetEcheqPaymentUseCase(repository, payments),
      inject: [ECHEQ_REPOSITORY, ECHEQ_PAYMENT_READER],
    },
    {
      provide: FindEcheqUseCase,
      useFactory: (repository: EcheqRepositoryPort) =>
        new FindEcheqUseCase(repository),
      inject: [ECHEQ_REPOSITORY],
    },
    {
      provide: ListEcheqsUseCase,
      useFactory: (repository: EcheqRepositoryPort) =>
        new ListEcheqsUseCase(repository),
      inject: [ECHEQ_REPOSITORY],
    },
    {
      provide: ListPendingEcheqsUseCase,
      useFactory: (repository: EcheqRepositoryPort, clock: EcheqClockPort) =>
        new ListPendingEcheqsUseCase(repository, clock),
      inject: [ECHEQ_REPOSITORY, ECHEQ_CLOCK],
    },
    {
      provide: ConciliateEcheqUseCase,
      useFactory: (repository: EcheqRepositoryPort) =>
        new ConciliateEcheqUseCase(repository),
      inject: [ECHEQ_REPOSITORY],
    },
    {
      provide: ListEcheqHistoryUseCase,
      useFactory: (repository: EcheqRepositoryPort) =>
        new ListEcheqHistoryUseCase(repository),
      inject: [ECHEQ_REPOSITORY],
    },
    {
      provide: AttachEcheqPhotoUseCase,
      useFactory: (
        repository: EcheqRepositoryPort,
        storage: EcheqPhotoStoragePort,
      ) => new AttachEcheqPhotoUseCase(repository, storage),
      inject: [ECHEQ_REPOSITORY, ECHEQ_PHOTO_STORAGE],
    },
    {
      provide: ReadEcheqPhotoUseCase,
      useFactory: (
        repository: EcheqRepositoryPort,
        storage: EcheqPhotoStoragePort,
      ) => new ReadEcheqPhotoUseCase(repository, storage),
      inject: [ECHEQ_REPOSITORY, ECHEQ_PHOTO_STORAGE],
    },
    {
      provide: RejectEcheqUseCase,
      useFactory: (repository: EcheqRepositoryPort) =>
        new RejectEcheqUseCase(repository),
      inject: [ECHEQ_REPOSITORY],
    },
  ],
})
export class EcheqModule {}
