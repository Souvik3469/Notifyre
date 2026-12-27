import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiSecurity, ApiOperation } from '@nestjs/swagger';
import { ApiKeyOrSessionGuard } from '../../common/guards/api-key-or-session.guard';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { CurrentProject } from '../../common/decorators/project.decorator';
import type { Project } from '@notifyre/database';
import { NotificationsService } from './notifications.service';
import { SendNotificationDto } from './dto/send-notification.dto';
import { ListNotificationsDto } from './dto/list-notifications.dto';

@ApiTags('Notifications')
@ApiSecurity('api-key')
@ApiSecurity('session')
@UseGuards(ApiKeyOrSessionGuard, RateLimitGuard)
@Controller('v1/notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Send a notification' })
  send(@CurrentProject() project: Project, @Body() dto: SendNotificationDto) {
    return this.notificationsService.send(project, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List notifications' })
  findAll(
    @CurrentProject() project: Project,
    @Query() query: ListNotificationsDto,
  ) {
    return this.notificationsService.findAll(project.id, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get notification with delivery timeline' })
  findOne(@CurrentProject() project: Project, @Param('id') id: string) {
    return this.notificationsService.findOne(project.id, id);
  }
}
