import { IsString, IsNotEmpty, IsEmail, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'dev@example.com' })
  @IsEmail()
  @MaxLength(255)
  email: string = '';

  @ApiProperty({ example: 'a-strong-password' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  password: string = '';
}
