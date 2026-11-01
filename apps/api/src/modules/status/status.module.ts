import { Module } from '@nestjs/common';
import { StatusController } from './status.controller';
import { HealthController } from './health.controller';
import { StatusService } from './status.service';

@Module({
  controllers: [StatusController, HealthController],
  providers: [StatusService],
})
export class StatusModule {}
