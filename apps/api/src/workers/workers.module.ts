import { Module } from '@nestjs/common';
import { RoutingModule } from '../modules/routing/routing.module';
import { DeliveryModule } from '../modules/delivery/delivery.module';
import { ProvidersModule } from '../providers/providers.module';
import { NotificationWorker } from './notification.worker';

@Module({
  imports: [RoutingModule, DeliveryModule, ProvidersModule],
  providers: [NotificationWorker],
})
export class WorkersModule {}
