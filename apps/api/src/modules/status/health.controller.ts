import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { BUILD_INFO, uptimeSeconds } from '../../common/build-info';

// Liveness and build identity only — deliberately no database or Redis call.
// Platform health checks poll this on a short interval, and every Redis command
// is metered on the Upstash free tier, so making this touch Redis would spend
// quota continuously for no diagnostic gain. /v1/status is where the dependency
// checks live.
@ApiTags('Status')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({
    summary:
      'Liveness probe and deployed build identity — no authentication required',
  })
  health() {
    return {
      status: 'ok',
      ...BUILD_INFO,
      uptimeSeconds: uptimeSeconds(),
    };
  }
}
