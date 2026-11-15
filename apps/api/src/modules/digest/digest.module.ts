import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUE_NAMES } from '@notifyre/types';
import { DigestSchedulerService } from './digest-scheduler.service';

@Module({
  imports: [BullModule.registerQueue({ name: QUEUE_NAMES.DIGEST })],
  providers: [DigestSchedulerService],
  // NotificationWorker schedules a digest job when it defers a channel.
  exports: [DigestSchedulerService],
})
export class DigestModule {}
