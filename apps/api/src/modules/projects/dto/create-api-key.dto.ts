import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateApiKeyDto {
  @ApiProperty({ example: 'Production Server' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string = '';
}
