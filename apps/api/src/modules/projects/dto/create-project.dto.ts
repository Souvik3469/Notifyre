import { IsString, IsNotEmpty, IsEmail, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateProjectDto {
  @ApiProperty({ example: 'My First Project' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string = '';

  @ApiProperty({ example: 'dev@example.com' })
  @IsEmail()
  @MaxLength(255)
  ownerEmail: string = '';
}
