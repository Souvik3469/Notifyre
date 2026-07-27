import {
  IsString,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsArray,
  IsEnum,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ChannelType } from '@notifyre/types';

export class SendNotificationDto {
  @ApiProperty({ example: 'usr_123abc' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  userId: string = '';

  @ApiProperty({ example: 'order.shipped' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  type: string = '';

  @ApiProperty({ example: 'order_456_shipped_notif' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  idempotencyKey: string = '';

  @ApiProperty({ example: { orderNumber: '#456' } })
  @IsObject()
  data: Record<string, unknown> = {};

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  templateId?: string;

  @ApiPropertyOptional({ enum: ChannelType, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(ChannelType, { each: true })
  channels?: ChannelType[];
}
