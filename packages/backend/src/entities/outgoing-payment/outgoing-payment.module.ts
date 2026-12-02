import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { OutgoingPaymentController } from './adapters/inbound/outgoing-payment.controller';
import { PrismaOutgoingPaymentRepository } from './adapters/outbound/prisma-outgoing-payment.repository';
import {
  OUTGOING_PAYMENT_REPOSITORY,
  OutgoingPaymentRepositoryPort,
} from './application/outgoing-payment.ports';
import {
  CreateOutgoingPaymentUseCase,
  FindOutgoingPaymentUseCase,
  ListOutgoingPaymentsUseCase,
} from './application/use-cases/outgoing-payment.use-cases';

@Module({
  imports: [PrismaModule],
  controllers: [OutgoingPaymentController],
  providers: [
    PrismaOutgoingPaymentRepository,
    {
      provide: OUTGOING_PAYMENT_REPOSITORY,
      useExisting: PrismaOutgoingPaymentRepository,
    },
    ...[
      CreateOutgoingPaymentUseCase,
      FindOutgoingPaymentUseCase,
      ListOutgoingPaymentsUseCase,
    ].map((useCase) => ({
      provide: useCase,
      useFactory: (repository: OutgoingPaymentRepositoryPort) =>
        new useCase(repository),
      inject: [OUTGOING_PAYMENT_REPOSITORY],
    })),
  ],
})
export class OutgoingPaymentModule {}
