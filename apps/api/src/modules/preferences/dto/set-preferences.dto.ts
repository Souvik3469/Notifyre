import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsBoolean,
  MaxLength,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { ChannelType } from '@notifyre/types';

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
}

export class SetPreferencesDto {
  @ApiProperty({ type: [PreferenceItemDto] })
  @ValidateNested({ each: true })
  @Type(() => PreferenceItemDto)
  @ArrayMinSize(1)
  preferences: PreferenceItemDto[] = [];
}
