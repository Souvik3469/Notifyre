import { Global, Module } from '@nestjs/common';
import { ApiKeyGuard } from './api-key.guard';
import { SessionGuard } from './session.guard';
import { ApiKeyOrSessionGuard } from './api-key-or-session.guard';

// Global so ApiKeyOrSessionGuard can inject ApiKeyGuard/SessionGuard as ordinary constructor
// deps — Nest's DI requires that even though @UseGuards(SomeGuard) alone doesn't.
@Global()
@Module({
  providers: [ApiKeyGuard, SessionGuard, ApiKeyOrSessionGuard],
  exports: [ApiKeyGuard, SessionGuard, ApiKeyOrSessionGuard],
})
export class GuardsModule {}
