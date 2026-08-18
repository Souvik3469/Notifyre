import { Controller, Get, Put, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiSecurity, ApiOperation } from '@nestjs/swagger';
import type { Project } from '@notifyre/database';
import { ApiKeyOrSessionGuard } from '../../common/guards/api-key-or-session.guard';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { CurrentProject } from '../../common/decorators/project.decorator';
import { PreferencesService } from './preferences.service';
import { SetPreferencesDto } from './dto/set-preferences.dto';

@ApiTags('User Preferences')
@ApiSecurity('api-key')
@ApiSecurity('session')
@UseGuards(ApiKeyOrSessionGuard, RateLimitGuard)
@Controller('v1/preferences')
export class PreferencesController {
  constructor(private readonly preferencesService: PreferencesService) {}

  @Get(':userId')
  @ApiOperation({
    summary: 'Get all preferences for a user across notification types',
  })
  findAll(@CurrentProject() project: Project, @Param('userId') userId: string) {
    return this.preferencesService.findAll(project.id, userId);
  }

  @Put(':userId')
  @ApiOperation({ summary: 'Set channel preferences for a user (upserts)' })
  upsertMany(
    @CurrentProject() project: Project,
    @Param('userId') userId: string,
    @Body() dto: SetPreferencesDto,
  ) {
    return this.preferencesService.upsertMany(project.id, userId, dto);
  }
}
