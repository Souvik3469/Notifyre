import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateProjectDto {
  @ApiProperty({ example: 'My Renamed Project' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string = '';
}
