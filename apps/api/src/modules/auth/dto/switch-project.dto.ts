import { IsString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SwitchProjectDto {
  @ApiProperty({ example: 'proj_uuid' })
  @IsString()
  @IsNotEmpty()
  projectId: string = '';
}
