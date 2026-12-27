import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Server } from 'http';
import { prisma } from '@notifyre/database';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { getRedisConnectionToken } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import { AppModule } from '../src/app.module';
import { createGlobalValidationPipe } from '../src/common/global-validation-pipe';
import { PwnedPasswordService } from '../src/modules/auth/pwned-password.service';
import { admitInSlidingWindow } from '../src/common/redis/sliding-window';

// Real integration test — hits a real Postgres + Redis (docker compose locally, service
// containers in CI), per guidelines/coding.md: "Integration tests: API routes hit a real
// test DB and real Redis — no mocked infrastructure."
describe('Notifyre API (e2e)', () => {
  let app: INestApplication<App>;
  // HaveIBeenPwned is a third party: never called from tests. Every signup here passes the
  // check unless a test says otherwise.
  const pwnedPasswords = { isPwned: jest.fn().mockResolvedValue(false) };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PwnedPasswordService)
      .useValue(pwnedPasswords)
      .compile();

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
      .addCookieAuth(
        'notifyre_session',
        { type: 'apiKey', in: 'cookie' },
        'session',
      )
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

    it('rejects signup with a breached password as a 422, without creating the account', async () => {
      const breachedEmail = `e2e-breached-${Date.now()}@example.com`;
      pwnedPasswords.isPwned.mockResolvedValueOnce(true);

      const res = await request(app.getHttpServer())
        .post('/v1/auth/signup')
        .send({ email: breachedEmail, password, name: 'Breached' })
        .expect(422);
      expect(res.body.error.code).toBe('PASSWORD_BREACHED');
      expect(
        await prisma.user.findUnique({ where: { email: breachedEmail } }),
      ).toBeNull();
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

  describe('auth: Google OAuth redirect endpoints', () => {
    it('redirects to Google when configured, or to the dashboard login with an error when not', async () => {
      // Deliberately environment-agnostic: GOOGLE_CLIENT_ID may or may not be set depending on
      // whether the machine running this has real Google credentials in .env (CI never does) —
      // this asserts whichever real behavior is actually correct for the current environment,
      // rather than hardcoding one and breaking the moment someone adds real credentials locally.
      const res = await request(app.getHttpServer())
        .get('/v1/auth/google')
        .expect(302);
      if (process.env.GOOGLE_CLIENT_ID) {
        expect(res.headers.location).toContain(
          'https://accounts.google.com/o/oauth2/v2/auth',
        );
      } else {
        expect(res.headers.location).toContain(
          '/login?error=google_not_configured',
        );
      }
    });

    it('redirects to the dashboard login with an error when Google reports the user declined consent', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/auth/google/callback')
        .query({ error: 'access_denied' })
        .expect(302);
      expect(res.headers.location).toContain('/login?error=google_cancelled');
    });

    it('redirects to the dashboard login with an error when code/state are missing entirely', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/auth/google/callback')
        .expect(302);
      expect(res.headers.location).toContain('/login?error=google_cancelled');
    });

    // Regression test: Google's real callback carries more query params than the OAuth2 spec
    // alone suggests (iss, scope, authuser, prompt — discovered against a real account). A first
    // fix attempt (a method-level @UsePipes override) still 400'd here, because Nest composes
    // pipes rather than letting a route-level one replace the global ValidationPipe — only
    // per-field @Query(key) extraction with a primitive type actually sidesteps it. This case is
    // what the earlier "not configured"/"missing"/"access_denied" tests never exercised.
    it('does not 400 when the callback carries extra query params Google actually sends', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/auth/google/callback')
        .query({
          code: 'fake',
          state: 'fake',
          iss: 'https://accounts.google.com',
          scope: 'email',
          authuser: '0',
          prompt: 'none',
        })
        .expect(302);
      expect(res.headers.location).not.toContain('VALIDATION_ERROR');
      expect(res.headers.location).toContain('/login?error=');
    });
  });

  describe('multi-project switching', () => {
    let agent: ReturnType<typeof request.agent>;
    let projectAId: string;
    let projectBId: string;

    beforeAll(async () => {
      agent = request.agent(app.getHttpServer());
      await agent
        .post('/v1/auth/signup')
        .send({
          email: `e2e-switch-${Date.now()}@example.com`,
          password: 'password123',
          name: 'E2E Switch Tester',
        })
        .expect(201);

      const projectA = await agent
        .post('/v1/projects')
        .send({ name: 'Project A' })
        .expect(201);
      projectAId = projectA.body.project.id;

      const projectB = await agent
        .post('/v1/projects')
        .send({ name: 'Project B' })
        .expect(201);
      projectBId = projectB.body.project.id;
    });

    it('defaults the active project to the first-created one and lists both', async () => {
      const res = await agent.get('/v1/auth/me').expect(200);
      expect(res.body.project.id).toBe(projectAId);
      const projects = res.body.projects as { id: string }[];
      expect(projects.map((p) => p.id)).toEqual([projectAId, projectBId]);
    });

    it('switches the active project and reflects it on the next /auth/me', async () => {
      const switchRes = await agent
        .post('/v1/auth/switch-project')
        .send({ projectId: projectBId })
        .expect(200);
      expect(switchRes.body.project.id).toBe(projectBId);

      const meRes = await agent.get('/v1/auth/me').expect(200);
      expect(meRes.body.project.id).toBe(projectBId);
    });

    it('resolves session-authenticated project-scoped routes against the newly active project', async () => {
      await agent
        .post('/v1/notifications')
        .send({
          userId: 'usr_switch',
          type: 'e2e.switch',
          idempotencyKey: `switch-${Date.now()}`,
          data: {},
        })
        .expect(202);

      const listRes = await agent.get('/v1/notifications').expect(200);
      const notifications = listRes.body.data as { userId: string }[];
      const created = notifications.find((n) => n.userId === 'usr_switch');
      expect(created).toBeDefined();
    });

    it('rejects switching to a project owned by a different account', async () => {
      const otherAgent = request.agent(app.getHttpServer());
      await otherAgent
        .post('/v1/auth/signup')
        .send({
          email: `e2e-switch-other-${Date.now()}@example.com`,
          password: 'password123',
          name: 'E2E Other',
        })
        .expect(201);
      const otherProject = await otherAgent
        .post('/v1/projects')
        .send({ name: 'Other Account Project' })
        .expect(201);

      await agent
        .post('/v1/auth/switch-project')
        .send({ projectId: otherProject.body.project.id })
        .expect(403);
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

  // Every test above sends one request at a time, which is why the races below went
  // unnoticed: a check-then-act bug only shows when requests overlap. These fire real
  // parallel HTTP requests at real Postgres and Redis. Each would fail on the old
  // code: dedup answered 500, and the get-then-set counters let bursts past the limit.
  describe('concurrency: parallel requests against shared state', () => {
    let agent: ReturnType<typeof request.agent>;
    let apiKey: string;
    let floodKey: string;

    const send = (key: string, idempotencyKey: string) =>
      request(app.getHttpServer())
        .post('/v1/notifications')
        .set('Authorization', `Bearer ${key}`)
        .send({
          userId: 'usr_race',
          type: 'e2e.race',
          idempotencyKey,
          data: {},
        });

    beforeAll(async () => {
      // Listen once on a real port. Without this, supertest starts a throwaway server
      // per request, and 120 of those at once reset connections before the guard runs.
      const server = app.getHttpServer() as unknown as Server;
      if (!server.listening) {
        await new Promise<void>((resolve) => server.listen(0, resolve));
      }

      agent = request.agent(server);
      await agent
        .post('/v1/auth/signup')
        .send({
          email: `e2e-race-${Date.now()}@example.com`,
          password: 'password123',
          name: 'Race Tester',
        })
        .expect(201);
      const a = await agent
        .post('/v1/projects')
        .send({ name: 'Race Project' })
        .expect(201);
      apiKey = a.body.apiKey.key;
      // A second project, so the rate-limit flood can't eat the first one's budget.
      const b = await agent
        .post('/v1/projects')
        .send({ name: 'Flood Project' })
        .expect(201);
      floodKey = b.body.apiKey.key;
    });

    it('sends 20 identical requests at once: one row, one fresh send, the rest duplicates, no 500', async () => {
      const idempotencyKey = `race-${Date.now()}`;
      const responses = await Promise.all(
        Array.from({ length: 20 }, () => send(apiKey, idempotencyKey)),
      );

      expect(responses.map((r) => r.status)).toEqual(Array(20).fill(202));
      const fresh = responses.filter((r) => r.body.duplicate === false);
      expect(fresh).toHaveLength(1);
      const ids = new Set(responses.map((r) => r.body.notificationId));
      expect(ids.size).toBe(1);
      expect(
        await prisma.notification.count({ where: { idempotencyKey } }),
      ).toBe(1);
    });

    it('replays a key after its 24h cache entry is gone: the original comes back, not a 500', async () => {
      const idempotencyKey = `expired-${Date.now()}`;
      const first = await send(apiKey, idempotencyKey).expect(202);

      // Simulate the TTL running out: the row stays, the cache entry does not.
      const project = await prisma.notification.findUniqueOrThrow({
        where: { id: first.body.notificationId },
        select: { projectId: true },
      });
      await app
        .get<Cache>(CACHE_MANAGER)
        .del(`nfy:dedup:${project.projectId}:${idempotencyKey}`);

      const replay = await send(apiKey, idempotencyKey).expect(202);
      expect(replay.body).toMatchObject({
        notificationId: first.body.notificationId,
        duplicate: true,
      });
    });

    it('creates one template name 10 times at once: one 201, the rest 409, no 500', async () => {
      const name = `race-template-${Date.now()}`;
      const responses = await Promise.all(
        Array.from({ length: 10 }, () =>
          request(app.getHttpServer())
            .post('/v1/templates')
            .set('Authorization', `Bearer ${apiKey}`)
            .send({ name, type: 'e2e.race', email: { subject: 'Hi' } }),
        ),
      );
      const statuses = responses.map((r) => r.status).sort();
      expect(statuses).toEqual([201, ...Array(9).fill(409)]);
    });

    it('lets exactly 100 of 120 parallel requests through the per-project limit', async () => {
      const responses = await Promise.all(
        Array.from({ length: 120 }, () =>
          request(app.getHttpServer())
            .get('/v1/notifications')
            .set('Authorization', `Bearer ${floodKey}`),
        ),
      );
      const ok = responses.filter((r) => r.status === 200).length;
      const limited = responses.filter((r) => r.status === 429).length;
      expect({ ok, limited }).toEqual({ ok: 100, limited: 20 });
    });

    it('lets only 10 of 15 parallel wrong-password logins from one IP reach the password check', async () => {
      const redis = app.get<Redis>(getRedisConnectionToken());
      const ip = '::ffff:127.0.0.1';
      // Start from a clean count: earlier tests in this file log in from the same IP.
      await redis.del(`authfail:${ip}`, `authfail:127.0.0.1`);

      const responses = await Promise.all(
        Array.from({ length: 15 }, () =>
          request(app.getHttpServer())
            .post('/v1/auth/login')
            .send({ email: 'nobody-race@example.com', password: 'wrong' }),
        ),
      );
      const statuses = responses.map((r) => r.status);
      expect(statuses.filter((s) => s === 401)).toHaveLength(10);
      expect(statuses.filter((s) => s === 429)).toHaveLength(5);

      await redis.del(`authfail:${ip}`, `authfail:127.0.0.1`);
    });
  });

  // security-audit.md #11: the sliding-window Lua script against the real Redis. Times are
  // synthetic (nowMs), so the window edges are exact and the test takes no wall-clock time.
  describe('sliding-window rate limit script (real Redis)', () => {
    let redis: Redis;
    let key: string;

    beforeEach(() => {
      redis = app.get<Redis>(getRedisConnectionToken());
      key = `e2e:sliding:${Date.now()}:${Math.random()}`;
    });

    afterEach(async () => {
      await redis.del(key);
    });

    const admit = (nowMs: number, countRejected = false) =>
      admitInSlidingWindow(redis, key, 3, 1000, { nowMs, countRejected });

    it('holds any window to the limit across the old boundary, then lets entries age out', async () => {
      expect([await admit(900), await admit(950), await admit(990)]).toEqual([
        true,
        true,
        true,
      ]);
      expect(await admit(1100)).toBe(false); // a fixed window would have reset at 1000
      expect(await redis.zcard(key)).toBe(3); // the refusal was not recorded
      expect(await admit(1899)).toBe(false); // 900 is 999 ms old: still inside the window
      expect(await admit(1900)).toBe(true); // a full window old: aged out
      expect(await redis.pttl(key)).toBeGreaterThan(0);
    });

    it('with countRejected, records refusals but keeps only the newest `limit`', async () => {
      for (const t of [0, 1, 2]) expect(await admit(t, true)).toBe(true);
      for (let t = 3; t < 50; t++) expect(await admit(t, true)).toBe(false);

      expect(await redis.zcard(key)).toBe(3);
      const scores = await redis.zrange(key, 0, -1, 'WITHSCORES');
      expect(scores.filter((_, i) => i % 2 === 1).map(Number)).toEqual([
        47, 48, 49,
      ]);
    });

    it('admits exactly `limit` of 50 parallel calls in the same millisecond', async () => {
      const results = await Promise.all(
        Array.from({ length: 50 }, () => admit(5000)),
      );
      expect(results.filter(Boolean)).toHaveLength(3);
      expect(await redis.zcard(key)).toBe(3);
    });
  });
});
