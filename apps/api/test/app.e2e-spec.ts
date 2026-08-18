import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import { prisma } from '@notifyre/database';
import { AppModule } from '../src/app.module';
import { createGlobalValidationPipe } from '../src/common/global-validation-pipe';

// Real integration test — hits a real Postgres + Redis (docker compose locally, service
// containers in CI), per guidelines/coding.md: "Integration tests: API routes hit a real
// test DB and real Redis — no mocked infrastructure."
describe('Notifyre API (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser(process.env.SESSION_SECRET));
    app.useGlobalPipes(createGlobalValidationPipe());

    // Swagger is wired imperatively in main.ts, not via AppModule — replicate it here
    // so this test exercises the same bootstrap behavior a real boot has.
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Notifyre API')
      .addBearerAuth(
        { type: 'apiKey', in: 'header', name: 'Authorization' },
        'api-key',
      )
      .addCookieAuth('notifyre_session', { type: 'apiKey', in: 'cookie' }, 'session')
      .build();
    SwaggerModule.setup(
      'docs',
      app,
      SwaggerModule.createDocument(app, swaggerConfig),
    );

    await app.init();
  });

  afterAll(async () => {
    await app.close();
    // `prisma` is a bare singleton from @notifyre/database, not a Nest-managed
    // provider — app.close() won't touch it, so the process hangs without this.
    await prisma.$disconnect();
  });

  it('serves Swagger docs at /docs', async () => {
    await request(app.getHttpServer()).get('/docs').expect(200);
  });

  it('rejects a notification send with no API key', async () => {
    await request(app.getHttpServer())
      .post('/v1/notifications')
      .send({
        userId: 'usr_1',
        type: 'test',
        idempotencyKey: 'e2e-noauth',
        data: {},
      })
      .expect(401);
  });

  describe('auth: signup, login, session, logout', () => {
    const email = `e2e-auth-${Date.now()}@example.com`;
    const password = 'password123';

    it('rejects creating a project with no session at all', async () => {
      await request(app.getHttpServer())
        .post('/v1/projects')
        .send({ name: 'Should Not Be Created' })
        .expect(401);
    });

    it('signs up, starts a session, and resolves via /v1/auth/me', async () => {
      const agent = request.agent(app.getHttpServer());

      const signupRes = await agent
        .post('/v1/auth/signup')
        .send({ email, password, name: 'E2E Auth Tester' })
        .expect(201);
      expect(signupRes.body).toMatchObject({ email, name: 'E2E Auth Tester' });

      const meRes = await agent.get('/v1/auth/me').expect(200);
      expect(meRes.body.user).toMatchObject({ email });
      expect(meRes.body.project).toBeNull();
    });

    it('rejects login with a wrong password', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ email, password: 'wrong-password' })
        .expect(401);
    });

    it('logs in with the right password and can log out, invalidating the session', async () => {
      const agent = request.agent(app.getHttpServer());

      await agent.post('/v1/auth/login').send({ email, password }).expect(200);
      await agent.get('/v1/auth/me').expect(200);

      await agent.post('/v1/auth/logout').expect(204);
      await agent.get('/v1/auth/me').expect(401);
    });
  });

  describe('the signup → create-project → send-notification flow', () => {
    let apiKey: string;
    let agent: ReturnType<typeof request.agent>;

    beforeAll(() => {
      agent = request.agent(app.getHttpServer());
    });

    it('signs up, creates a project, and returns a usable API key', async () => {
      await agent
        .post('/v1/auth/signup')
        .send({
          email: `e2e-${Date.now()}@example.com`,
          password: 'password123',
          name: 'E2E Tester',
        })
        .expect(201);

      const res = await agent
        .post('/v1/projects')
        .send({ name: 'E2E Test Project' })
        .expect(201);

      expect(res.body.apiKey.key).toMatch(/^nfy_test_/);
      apiKey = res.body.apiKey.key;
    });

    it('sends a notification using that key', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/notifications')
        .set('Authorization', `Bearer ${apiKey}`)
        .send({
          userId: 'usr_e2e',
          type: 'e2e.test',
          idempotencyKey: `e2e-${Date.now()}`,
          data: {},
        })
        .expect(202);

      expect(res.body).toMatchObject({ status: 'queued', duplicate: false });
    });

    it('rejects an unknown field on the request body', async () => {
      await request(app.getHttpServer())
        .post('/v1/notifications')
        .set('Authorization', `Bearer ${apiKey}`)
        .send({
          userId: 'usr_e2e',
          type: 'e2e.test',
          idempotencyKey: `e2e-bad-${Date.now()}`,
          data: {},
          bogusField: true,
        })
        .expect(400);
    });
  });

  describe('templates', () => {
    let apiKey: string;
    let templateId: string;
    let agent: ReturnType<typeof request.agent>;

    beforeAll(async () => {
      agent = request.agent(app.getHttpServer());
      await agent
        .post('/v1/auth/signup')
        .send({
          email: `e2e-templates-${Date.now()}@example.com`,
          password: 'password123',
          name: 'E2E Templates Tester',
        })
        .expect(201);

      const res = await agent
        .post('/v1/projects')
        .send({ name: 'E2E Templates Project' })
        .expect(201);
      apiKey = res.body.apiKey.key;
    });

    it('creates a template', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/templates')
        .set('Authorization', `Bearer ${apiKey}`)
        .send({
          name: 'e2e-template',
          type: 'e2e.test',
          email: { subject: 'Hi' },
        })
        .expect(201);
      templateId = res.body.id;
    });

    // Regression test: CreateTemplateDto's `name`/`type` originally had `= ''` default
    // initializers. Wrapped in PartialType() for this route, class-transformer ran those
    // initializers before checking what the request actually provided, so @IsOptional()
    // never saw `undefined` — every partial update failed with "name/type should not be
    // empty" even though neither field was in the request body. A service-level unit test
    // can't catch this; it only shows up through the real ValidationPipe.
    it('accepts a partial update touching only one nested field', async () => {
      const res = await request(app.getHttpServer())
        .put(`/v1/templates/${templateId}`)
        .set('Authorization', `Bearer ${apiKey}`)
        .send({ email: { subject: 'Updated subject' } })
        .expect(200);
      expect(res.body.emailSubject).toBe('Updated subject');
    });
  });
});
