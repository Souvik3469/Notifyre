import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

// Google's redirect back here carries `state` always, plus either `code` (success) or `error`
// (user declined consent, or another OAuth-level failure) — never both. All optional at the DTO
// level so a legitimate failure response doesn't 400 before the controller gets a chance to
// redirect back to the dashboard with a friendly error instead of a raw validation error.
export class GoogleCallbackDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  error?: string;
}
