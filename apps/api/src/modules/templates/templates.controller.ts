import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiSecurity, ApiOperation } from '@nestjs/swagger';
import type { Project } from '@notifyre/database';
import { ApiKeyOrSessionGuard } from '../../common/guards/api-key-or-session.guard';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { CurrentProject } from '../../common/decorators/project.decorator';
import { TemplatesService } from './templates.service';
import { CreateTemplateDto } from './dto/create-template.dto';
import { UpdateTemplateDto } from './dto/update-template.dto';

@ApiTags('Templates')
@ApiSecurity('api-key')
@ApiSecurity('session')
@UseGuards(ApiKeyOrSessionGuard, RateLimitGuard)
@Controller('v1/templates')
export class TemplatesController {
  constructor(private readonly templatesService: TemplatesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a notification template' })
  create(@CurrentProject() project: Project, @Body() dto: CreateTemplateDto) {
    return this.templatesService.create(project.id, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List templates (summaries only, no content fields)',
  })
  findAll(@CurrentProject() project: Project) {
    return this.templatesService.findAll(project.id);
  }

  @Get(':templateId')
  @ApiOperation({ summary: 'Get full template with all content fields' })
  findOne(
    @CurrentProject() project: Project,
    @Param('templateId') templateId: string,
  ) {
    return this.templatesService.findOne(project.id, templateId);
  }

  @Put(':templateId')
  @ApiOperation({ summary: 'Update a template (partial updates supported)' })
  update(
    @CurrentProject() project: Project,
    @Param('templateId') templateId: string,
    @Body() dto: UpdateTemplateDto,
  ) {
    return this.templatesService.update(project.id, templateId, dto);
  }

  @Delete(':templateId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a template' })
  async remove(
    @CurrentProject() project: Project,
    @Param('templateId') templateId: string,
  ) {
    await this.templatesService.remove(project.id, templateId);
  }
}
