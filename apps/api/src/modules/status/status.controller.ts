import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { StatusService } from './status.service';
import { RouteIpRateLimit } from '../../common/guards/route-ip-rate-limit.guard';

// Deliberately no ApiKeyGuard — a status page has to be readable by a visitor who
// isn't (and never will be) an authenticated developer. Nothing here is project-scoped
// or sensitive: just whether the shared database/Redis are currently reachable.
@ApiTags('Status')
@Controller('v1/status')
// Generous on purpose: the dashboard status page and uptime monitors poll every few seconds and
// never come near this. It only stops one client hammering the endpoint, since every call runs a
// real database query and a Redis PING.
@RouteIpRateLimit({ route: 'status', maxRequests: 60, windowMs: 60 * 1000 })
export class StatusController {
  constructor(private readonly statusService: StatusService) {}

  @Get()
  @ApiOperation({
    summary: 'Public system status — no authentication required',
  })
  check() {
    return this.statusService.check();
  }
}
