import { Module } from '@nestjs/common';
import { PreferencesModule } from '../modules/preferences/preferences.module';
import { NotificationsGateway } from './notifications.gateway';

@Module({
  imports: [PreferencesModule],
  providers: [NotificationsGateway],
})
export class WebsocketModule {}
