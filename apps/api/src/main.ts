import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { IoAdapter } from '@nestjs/platform-socket.io';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { createGlobalValidationPipe } from './common/global-validation-pipe';
import { BUILD_INFO } from './common/build-info';
import { applySecurityHeaders } from './common/security-headers';

const NOTIFICATION_BODY_LIMIT_BYTES = 100 * 1024;

async function bootstrap() {
  // Body parsing is configured here with explicit limits instead of relying on the framework
  // default, which can change silently across upgrades.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  // Behind a single reverse proxy (Render/Railway/Heroku-style) in production — without this,
  // req.ip resolves to the proxy's own address for every request, collapsing IpRateLimitGuard/
  // AuthRateLimitGuard's per-IP buckets into one shared bucket for all real clients.
  if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  applySecurityHeaders(app);

  // Payload limits: 100 KB for sending notifications, 1 MB everywhere else. Oversized bodies
  // get a 413 before they reach validation. The notifications check reads Content-Length; a
  // chunked body without one is still capped by the 1 MB parser limit.
  app.use(
    '/v1/notifications',
    (req: Request, res: Response, next: NextFunction) => {
      if (
        Number(req.headers['content-length'] ?? 0) >
        NOTIFICATION_BODY_LIMIT_BYTES
      ) {
        res.status(413).json({
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: 'Notification payload exceeds 100 KB',
          },
        });
        return;
      }
      next();
    },
  );
  app.useBodyParser('json', { limit: '1mb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '1mb' });

  app.use(cookieParser(process.env.SESSION_SECRET));

  app.useGlobalPipes(createGlobalValidationPipe());

  app.useWebSocketAdapter(new IoAdapter(app));

  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(','),
    credentials: true,
  });

  // Swagger — auto-generated API docs
  const config = new DocumentBuilder()
    .setTitle('Notifyre API')
    .setDescription('Notification infrastructure as a service')
    .setVersion(BUILD_INFO.version)
    .addBearerAuth(
      { type: 'apiKey', in: 'header', name: 'Authorization' },
      'api-key',
    )
    .addCookieAuth(
      'notifyre_session',
      { type: 'apiKey', in: 'cookie' },
      'session',
    )
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  // Render/Railway/Heroku-style platforms inject PORT and require the app to bind to it —
  // takes priority over API_PORT, which stays the local-dev/explicit-override knob.
  const port = process.env.PORT ?? process.env.API_PORT ?? 3001;
  await app.listen(port);
  console.log(`Notifyre API running on http://localhost:${port}`);
  console.log(`API docs available at http://localhost:${port}/docs`);
  console.log(`Build ${BUILD_INFO.version} (${BUILD_INFO.commit})`);
}
void bootstrap();
