import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsBoolean,
  IsOptional,
  MaxLength,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ChannelType, NotificationFrequency } from '@notifyre/types';

class PreferenceItemDto {
  @ApiProperty({
    example: 'order.shipped',
    description: 'A notification type, or "*" for all types',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  notificationType: string = '';

  @ApiProperty({ enum: ChannelType })
  @IsEnum(ChannelType)
  channel: ChannelType = ChannelType.EMAIL;

  @ApiProperty({ example: false })
  @IsBoolean()
  enabled: boolean = true;

  @ApiPropertyOptional({
    enum: NotificationFrequency,
    description:
      'INSTANT (default) sends immediately; DIGEST batches into a periodic summary instead.',
  })
  @IsOptional()
  @IsEnum(NotificationFrequency)
  frequency?: NotificationFrequency;
}

export class SetPreferencesDto {
  @ApiProperty({ type: [PreferenceItemDto] })
  @ValidateNested({ each: true })
  @Type(() => PreferenceItemDto)
  @ArrayMinSize(1)
  preferences: PreferenceItemDto[] = [];
}
