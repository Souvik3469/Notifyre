import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { applySecurityHeaders } from './security-headers';

@Controller()
class ProbeController {
  @Get('v1/status')
  status() {
    return { ok: true };
  }

  @Get('docs')
  docs() {
    return { ok: true };
  }
}

describe('applySecurityHeaders', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [ProbeController],
    }).compile();
    app = mod.createNestApplication();
    applySecurityHeaders(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('sets a restrictive content-security-policy on normal routes', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/status')
      .expect(200);

    const csp = res.headers['content-security-policy'];
    expect(csp).toContain("default-src 'self'");
    // script-src is the one that matters for XSS. helmet's own default allows
    // 'unsafe-inline' under style-src, so asserting the whole header has none
    // would be asserting against upstream's default rather than our policy.
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("object-src 'none'");
  });

  it('sets nosniff and frame protection', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/status')
      .expect(200);

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  it('sets HSTS', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/status')
      .expect(200);

    expect(res.headers['strict-transport-security']).toContain('max-age=');
  });

  it('relaxes script/style on /docs so Swagger UI can render itself', async () => {
    const res = await request(app.getHttpServer()).get('/docs').expect(200);

    const csp = res.headers['content-security-policy'];
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
  });

  it('still forbids framing of /docs', async () => {
    const res = await request(app.getHttpServer()).get('/docs').expect(200);

    expect(res.headers['content-security-policy']).toContain(
      "frame-ancestors 'none'",
    );
  });

  it('allows cross-origin reads, since the dashboard is on another origin', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/status')
      .expect(200);

    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });
});
