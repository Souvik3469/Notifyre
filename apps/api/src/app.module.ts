import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { CacheModule } from '@nestjs/cache-manager';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { RedisModule } from '@nestjs-modules/ioredis';
import { Keyv } from 'keyv';
import KeyvRedis from '@keyv/redis';
import { APP_FILTER } from '@nestjs/core';
import { configuration } from './config/configuration';
import { validate } from './config/config.validation';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { GuardsModule } from './common/guards/guards.module';
import { AuthModule } from './modules/auth/auth.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { PreferencesModule } from './modules/preferences/preferences.module';
import { WidgetModule } from './modules/widget/widget.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { DigestModule } from './modules/digest/digest.module';
import { StatusModule } from './modules/status/status.module';
import { ProvidersModule } from './providers/providers.module';
import { WorkersModule } from './workers/workers.module';
import { WebsocketModule } from './websocket/websocket.module';

@Module({
  imports: [
    // Infrastructure — global, available everywhere
    ConfigModule.forRoot({ isGlobal: true, load: [configuration], validate }),
    ScheduleModule.forRoot(),
    RedisModule.forRootAsync({
      useFactory: (configService: ConfigService) => ({
        type: 'single',
        url: configService.get('redis.url'),
      }),
      inject: [ConfigService],
    }),
    BullModule.forRootAsync({
      useFactory: (configService: ConfigService) => ({
        connection: { url: configService.get('redis.url') },
      }),
      inject: [ConfigService],
    }),
    CacheModule.registerAsync({
      isGlobal: true,
      useFactory: (configService: ConfigService) => ({
        stores: [
          new Keyv({ store: new KeyvRedis(configService.get('redis.url')) }),
        ],
      }),
      inject: [ConfigService],
    }),
    JwtModule.registerAsync({
      global: true,
      useFactory: (configService: ConfigService) => ({
        secret: configService.get('jwt.secret'),
        signOptions: { expiresIn: configService.get('jwt.expiresIn') },
      }),
      inject: [ConfigService],
    }),

    GuardsModule,

    // Feature modules
    AuthModule,
    NotificationsModule,
    ProjectsModule,
    TemplatesModule,
    PreferencesModule,
    WidgetModule,
    AnalyticsModule,
    DigestModule,
    StatusModule,
    ProvidersModule,
    WorkersModule,
    WebsocketModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
export class AppModule {}
