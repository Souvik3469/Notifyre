import {
  Controller,
  Post,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiSecurity, ApiOperation } from '@nestjs/swagger';
import type { Project } from '@notifyre/database';
import { ApiKeyGuard } from '../../common/guards/api-key.guard';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { CurrentProject } from '../../common/decorators/project.decorator';
import { WidgetService } from './widget.service';
import { MintWidgetTokenDto } from './dto/mint-widget-token.dto';

@ApiTags('Widget Auth')
@ApiSecurity('api-key')
@UseGuards(ApiKeyGuard, RateLimitGuard)
@Controller('v1/widget')
export class WidgetController {
  constructor(private readonly widgetService: WidgetService) {}

  @Post('token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Generate a short-lived JWT for authenticating the embeddable widget',
  })
  mintToken(
    @CurrentProject() project: Project,
    @Body() dto: MintWidgetTokenDto,
  ) {
    return this.widgetService.mintToken(project, dto);
  }
}
