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
import type { Project } from '@notifyre/database';
import { ApiKeyGuard } from '../../common/guards/api-key.guard';
import { IpRateLimitGuard } from '../../common/guards/ip-rate-limit.guard';
import { CurrentProject } from '../../common/decorators/project.decorator';
import { ProjectsService } from './projects.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { UpdateProjectDto } from './dto/update-project.dto';

@ApiTags('Projects')
@Controller('v1/projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  @UseGuards(IpRateLimitGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a project — returns the first API key (shown once)',
  })
  create(@Body() dto: CreateProjectDto) {
    return this.projectsService.createProject(dto);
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
  @UseGuards(ApiKeyGuard)
  @ApiSecurity('api-key')
  @ApiOperation({ summary: 'Rename a project (requires a valid key for it)' })
  updateProject(
    @CurrentProject() project: Project,
    @Param('projectId') projectId: string,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.projectsService.updateProject(project, projectId, dto);
  }

  @Get(':projectId/api-keys')
  @UseGuards(ApiKeyGuard)
  @ApiSecurity('api-key')
  @ApiOperation({
    summary:
      "List a project's API keys (requires a valid key for that project)",
  })
  listApiKeys(
    @CurrentProject() project: Project,
    @Param('projectId') projectId: string,
  ) {
    return this.projectsService.listApiKeys(project, projectId);
  }

  @Post(':projectId/api-keys')
  @UseGuards(ApiKeyGuard)
  @ApiSecurity('api-key')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Generate a new API key for a project' })
  createApiKey(
    @CurrentProject() project: Project,
    @Param('projectId') projectId: string,
    @Body() dto: CreateApiKeyDto,
  ) {
    return this.projectsService.createApiKey(project, projectId, dto);
  }

  @Delete(':projectId/api-keys/:keyId')
  @UseGuards(ApiKeyGuard)
  @ApiSecurity('api-key')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke an API key immediately' })
  async revokeApiKey(
    @CurrentProject() project: Project,
    @Param('projectId') projectId: string,
    @Param('keyId') keyId: string,
  ) {
    await this.projectsService.revokeApiKey(project, projectId, keyId);
  }
}
