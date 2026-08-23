import {
  IsString,
  IsNotEmpty,
  IsEmail,
  MinLength,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SignupDto {
  @ApiProperty({ example: 'dev@example.com' })
  @IsEmail()
  @MaxLength(255)
  email: string = '';

  @ApiProperty({ example: 'a-strong-password' })
  @IsString()
  @MinLength(8)
  @MaxLength(255)
  password: string = '';

  @ApiProperty({ example: 'Jane Developer' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string = '';
}
