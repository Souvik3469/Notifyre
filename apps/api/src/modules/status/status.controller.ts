import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { StatusService } from './status.service';

// Deliberately no ApiKeyGuard — a status page has to be readable by a visitor who
// isn't (and never will be) an authenticated developer. Nothing here is project-scoped
// or sensitive: just whether the shared database/Redis are currently reachable.
@ApiTags('Status')
@Controller('v1/status')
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
