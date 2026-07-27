import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class EmailContentDto {
  @ApiPropertyOptional({ example: 'Your order {{orderNumber}} has shipped!' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  subject?: string;

  @ApiPropertyOptional({
    example: '<p>Hi {{firstName}}, your order is on its way.</p>',
  })
  @IsOptional()
  @IsString()
  html?: string;

  @ApiPropertyOptional({
    example: 'Hi {{firstName}}, your order {{orderNumber}} is on its way.',
  })
  @IsOptional()
  @IsString()
  text?: string;
}

class InAppContentDto {
  @ApiPropertyOptional({ example: 'Order {{orderNumber}} shipped' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @ApiPropertyOptional({ example: 'Your order is on its way. Track it here.' })
  @IsOptional()
  @IsString()
  body?: string;

  @ApiPropertyOptional({ example: '{{trackingUrl}}' })
  @IsOptional()
  @IsString()
  actionUrl?: string;
}

export class CreateTemplateDto {
  // No `= ''` default here (unlike other DTOs in this codebase) — this class is wrapped in
  // PartialType() for updates, and class-transformer runs field initializers before checking
  // what was actually provided, so a default value defeats @IsOptional()'s undefined-check.
  @ApiProperty({ example: 'order-shipped' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @ApiProperty({ example: 'order.shipped' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  type!: string;

  @ApiPropertyOptional({ type: EmailContentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => EmailContentDto)
  email?: EmailContentDto;

  @ApiPropertyOptional({ type: InAppContentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => InAppContentDto)
  inapp?: InAppContentDto;
}
