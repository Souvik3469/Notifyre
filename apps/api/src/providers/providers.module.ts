import { Module } from '@nestjs/common';
import { EmailProvider } from './email.provider';
import { InAppProvider } from './inapp.provider';
import { ProviderFactory } from './provider.factory';

@Module({
  providers: [EmailProvider, InAppProvider, ProviderFactory],
  exports: [ProviderFactory],
})
export class ProvidersModule {}
