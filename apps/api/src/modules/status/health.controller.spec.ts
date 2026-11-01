import { HealthController } from './health.controller';
import { BUILD_INFO } from '../../common/build-info';

describe('HealthController', () => {
  const controller = new HealthController();

  it('reports ok with the build identity of the running process', () => {
    const result = controller.health();

    expect(result.status).toBe('ok');
    expect(result.version).toBe(BUILD_INFO.version);
    expect(result.commit).toBe(BUILD_INFO.commit);
    expect(result.startedAt).toBe(BUILD_INFO.startedAt);
  });

  it('resolves a real version rather than falling back to unknown', () => {
    // Guards the __dirname-relative package.json lookup in build-info, which has
    // to resolve identically from src/ under Jest and from dist/ in production.
    expect(controller.health().version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('reports uptime as a non-negative number of seconds', () => {
    expect(controller.health().uptimeSeconds).toBeGreaterThanOrEqual(0);
  });
});
