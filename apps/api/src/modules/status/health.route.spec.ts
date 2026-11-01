import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { HealthController } from './health.controller';

// Guards the route path itself: the unit spec calls the method directly and would
// still pass if @Controller('health') were wrong or the controller unregistered.
describe('GET /health', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();
    app = mod.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('is reachable at /health without authentication', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);

    expect(res.body.status).toBe('ok');
    expect(res.body.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(res.body).toHaveProperty('commit');
    expect(res.body).toHaveProperty('uptimeSeconds');
  });
});
