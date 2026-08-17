import {
  IsString,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsArray,
  IsEnum,
  IsISO8601,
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

  @ApiPropertyOptional({
    example: '2024-03-28T15:00:00.000Z',
    description:
      'ISO 8601 datetime to deliver at instead of immediately. Omit to send now; a time already in the past is treated as immediate.',
  })
  @IsOptional()
  @IsISO8601()
  scheduledAt?: string;
}
