import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { ApiKeyOrSessionGuard } from '../../common/guards/api-key-or-session.guard';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { createGlobalValidationPipe } from '../../common/global-validation-pipe';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';

// security-audit.md #12: GET /v1/notifications took raw @Query() strings, so a malformed query
// reached Prisma with a shape it doesn't expect and surfaced as a 500. Runs through real Express,
// the real global ValidationPipe and the real exception filter. Both query parsers are covered:
// Express 5's default ("simple") keeps `status[x]` as a literal key, while "extended" (qs) turns
// it into a nested object, which is the shape that used to reach Prisma.
describe.each(['simple', 'extended'] as const)(
  'GET /v1/notifications query validation (%s query parser)',
  (parser) => {
    let app: NestExpressApplication;
    const findAll = jest.fn();

    beforeAll(async () => {
      const mod = await Test.createTestingModule({
        controllers: [NotificationsController],
        providers: [{ provide: NotificationsService, useValue: { findAll } }],
      })
        .overrideGuard(ApiKeyOrSessionGuard)
        .useValue({
          canActivate: (ctx: {
            switchToHttp: () => { getRequest: () => { project?: unknown } };
          }) => {
            ctx.switchToHttp().getRequest().project = { id: 'proj_1' };
            return true;
          },
        })
        .overrideGuard(RateLimitGuard)
        .useValue({ canActivate: () => true })
        .compile();
      app = mod.createNestApplication<NestExpressApplication>();
      app.set('query parser', parser);
      app.useGlobalPipes(createGlobalValidationPipe());
      app.useGlobalFilters(new AllExceptionsFilter());
      await app.init();
    });

    afterAll(async () => {
      await app.close();
    });

    beforeEach(() => {
      findAll.mockReset();
      findAll.mockResolvedValue({ data: [], nextCursor: null });
    });

    const get = (query: string) =>
      request(app.getHttpServer()).get(`/v1/notifications${query}`);

    it.each([
      '?status[x]=y',
      '?userId[$ne]=1',
      '?type[]=a&type[]=b',
      '?limit=abc',
      '?limit=0',
      '?limit=1.5',
      '?cursor=not-a-date',
      '?unknownParam=1',
    ])(
      'rejects %s with a 400 VALIDATION_ERROR, never reaching the service',
      async (query) => {
        const res = await get(query).expect(400);

        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(findAll).not.toHaveBeenCalled();
      },
    );

    it('passes a well-formed query through, with limit as a number', async () => {
      const cursor = '2026-12-01T00:00:00.000Z';
      await get(
        `?userId=u1&type=order.shipped&status=FAILED&limit=20&cursor=${cursor}`,
      ).expect(200);

      expect(findAll).toHaveBeenCalledWith('proj_1', {
        userId: 'u1',
        type: 'order.shipped',
        status: 'FAILED',
        limit: 20,
        cursor,
      });
    });

    it('still accepts no query at all', async () => {
      await get('').expect(200);
      expect(findAll).toHaveBeenCalledWith('proj_1', {});
    });

    it('keeps accepting a limit above 100 (the service clamps it, as before)', async () => {
      await get('?limit=500').expect(200);
      expect(findAll).toHaveBeenCalledWith('proj_1', { limit: 500 });
    });
  },
);
