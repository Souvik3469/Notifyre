import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateProjectDto {
  @ApiProperty({ example: 'My First Project' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string = '';
}
