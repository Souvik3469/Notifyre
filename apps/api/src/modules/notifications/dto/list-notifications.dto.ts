import { Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

// Each field is a plain string (or an integer), so a query param that Express parses into an
// array or nested object (`?status[x]=y`, `?type=a&type=b`) is a 400 here rather than an
// unexpected shape handed to Prisma (security-audit.md #12). Filters keep their existing
// semantics: `status` is matched exactly as stored (upper case), and an empty value means "no
// filter".
export class ListNotificationsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  userId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  type?: string;

  @ApiPropertyOptional({ description: 'Stored status, e.g. FAILED' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  status?: string;

  @ApiPropertyOptional({
    description: 'Page size; values above 100 are clamped to 100',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;

  @ApiPropertyOptional({ description: 'nextCursor from the previous page' })
  @IsOptional()
  @IsISO8601()
  cursor?: string;
}
