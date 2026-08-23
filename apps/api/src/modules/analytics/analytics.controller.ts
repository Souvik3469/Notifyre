import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiSecurity, ApiOperation } from '@nestjs/swagger';
import type { Project } from '@notifyre/database';
import { ApiKeyOrSessionGuard } from '../../common/guards/api-key-or-session.guard';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { CurrentProject } from '../../common/decorators/project.decorator';
import { AnalyticsService } from './analytics.service';
import { OverviewQueryDto } from './dto/overview-query.dto';
import { TimeseriesQueryDto } from './dto/timeseries-query.dto';

@ApiTags('Analytics')
@ApiSecurity('api-key')
@ApiSecurity('session')
@UseGuards(ApiKeyOrSessionGuard, RateLimitGuard)
@Controller('v1/analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Aggregate delivery stats for the project' })
  getOverview(
    @CurrentProject() project: Project,
    @Query() query: OverviewQueryDto,
  ) {
    return this.analyticsService.getOverview(project.id, query);
  }

  @Get('timeseries')
  @ApiOperation({ summary: 'Hourly/daily delivery counts for charting' })
  getTimeseries(
    @CurrentProject() project: Project,
    @Query() query: TimeseriesQueryDto,
  ) {
    return this.analyticsService.getTimeseries(project.id, query);
  }
}
