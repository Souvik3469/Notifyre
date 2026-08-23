import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiSecurity, ApiOperation } from '@nestjs/swagger';
import type { Project, User } from '@notifyre/database';
import { ApiKeyGuard } from '../../common/guards/api-key.guard';
import { SessionGuard } from '../../common/guards/session.guard';
import { CurrentProject } from '../../common/decorators/project.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ProjectsService } from './projects.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { UpdateProjectDto } from './dto/update-project.dto';

@ApiTags('Projects')
@Controller('v1/projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  @UseGuards(SessionGuard)
  @ApiSecurity('session')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Create a project for the logged-in user — returns the first API key (shown once)',
  })
  create(@CurrentUser() user: User, @Body() dto: CreateProjectDto) {
    return this.projectsService.createProject(user, dto);
  }

  @Get('me')
  @UseGuards(ApiKeyGuard)
  @ApiSecurity('api-key')
  @ApiOperation({
    summary: 'Get the project associated with the current API key',
  })
  getCurrentProject(@CurrentProject() project: Project) {
    return this.projectsService.getCurrentProject(project);
  }

  @Patch(':projectId')
  @UseGuards(SessionGuard)
  @ApiSecurity('session')
  @ApiOperation({ summary: 'Rename a project you own' })
  updateProject(
    @CurrentUser() user: User,
    @Param('projectId') projectId: string,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.projectsService.updateProject(user, projectId, dto);
  }

  @Get(':projectId/api-keys')
  @UseGuards(SessionGuard)
  @ApiSecurity('session')
  @ApiOperation({ summary: "List a project's API keys (requires ownership)" })
  listApiKeys(
    @CurrentUser() user: User,
    @Param('projectId') projectId: string,
  ) {
    return this.projectsService.listApiKeys(user, projectId);
  }

  @Post(':projectId/api-keys')
  @UseGuards(SessionGuard)
  @ApiSecurity('session')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Generate a new API key for a project you own' })
  createApiKey(
    @CurrentUser() user: User,
    @Param('projectId') projectId: string,
    @Body() dto: CreateApiKeyDto,
  ) {
    return this.projectsService.createApiKey(user, projectId, dto);
  }

  @Delete(':projectId/api-keys/:keyId')
  @UseGuards(SessionGuard)
  @ApiSecurity('session')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke an API key immediately' })
  async revokeApiKey(
    @CurrentUser() user: User,
    @Param('projectId') projectId: string,
    @Param('keyId') keyId: string,
  ) {
    await this.projectsService.revokeApiKey(user, projectId, keyId);
  }
}
