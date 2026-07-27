import { Injectable } from '@nestjs/common';
import { EmailProvider } from './email.provider';
import { InAppProvider } from './inapp.provider';
import type { NotificationProvider } from './provider.interface';

@Injectable()
export class ProviderFactory {
  private readonly providers: Map<string, NotificationProvider>;

  constructor(
    private readonly emailProvider: EmailProvider,
    private readonly inAppProvider: InAppProvider,
  ) {
    this.providers = new Map<string, NotificationProvider>([
      ['email', emailProvider],
      ['inapp', inAppProvider],
    ]);
  }

  getProvider(channel: string): NotificationProvider {
    const provider = this.providers.get(channel);
    if (!provider)
      throw new Error(`No provider registered for channel: ${channel}`);
    return provider;
  }
}
