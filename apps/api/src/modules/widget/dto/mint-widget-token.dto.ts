import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class MintWidgetTokenDto {
  @ApiProperty({ example: 'usr_123abc' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  userId: string = '';
}
