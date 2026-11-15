import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUE_NAMES } from '@notifyre/types';
import { RoutingModule } from '../modules/routing/routing.module';
import { DeliveryModule } from '../modules/delivery/delivery.module';
import { ProvidersModule } from '../providers/providers.module';
import { DigestModule } from '../modules/digest/digest.module';
import { NotificationWorker } from './notification.worker';
import { DigestWorker } from './digest.worker';

@Module({
  imports: [
    RoutingModule,
    DeliveryModule,
    ProvidersModule,
    DigestModule,
    // DigestWorker enqueues onto the notification queue once a batch is summarized.
    BullModule.registerQueue({ name: QUEUE_NAMES.NOTIFICATION }),
  ],
  providers: [NotificationWorker, DigestWorker],
})
export class WorkersModule {}
