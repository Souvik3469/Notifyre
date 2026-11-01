import { prisma } from '@notifyre/database';
import { StatusService } from './status.service';

jest.mock('@notifyre/database', () => ({
  prisma: { $queryRaw: jest.fn() },
}));

describe('StatusService', () => {
  let redis: { ping: jest.Mock };
  let service: StatusService;

  beforeEach(() => {
    jest.clearAllMocks();
    redis = { ping: jest.fn() };
    service = new StatusService(redis as never);
  });

  it('reports operational when both database and redis are reachable', async () => {
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ '?column?': 1 }]);
    redis.ping.mockResolvedValue('PONG');

    const result = await service.check();

    expect(result.status).toBe('operational');
    expect(result.checks.database.status).toBe('up');
    expect(result.checks.redis.status).toBe('up');
    expect(result.checks.database.latencyMs).toEqual(expect.any(Number));
    expect(typeof result.timestamp).toBe('string');
  });

  it('includes the build identity so a caller can tell which deploy answered', async () => {
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ '?column?': 1 }]);
    redis.ping.mockResolvedValue('PONG');

    const result = await service.check();

    expect(result.build.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(typeof result.build.commit).toBe('string');
    expect(result.build.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });

  it('reports degraded when the database check throws', async () => {
    (prisma.$queryRaw as jest.Mock).mockRejectedValue(
      new Error('connection refused'),
    );
    redis.ping.mockResolvedValue('PONG');

    const result = await service.check();

    expect(result.status).toBe('degraded');
    expect(result.checks.database).toEqual({ status: 'down', latencyMs: null });
    expect(result.checks.redis.status).toBe('up');
  });

  it('reports degraded when the redis check throws', async () => {
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ '?column?': 1 }]);
    redis.ping.mockRejectedValue(new Error('ECONNREFUSED'));

    const result = await service.check();

    expect(result.status).toBe('degraded');
    expect(result.checks.redis).toEqual({ status: 'down', latencyMs: null });
    expect(result.checks.database.status).toBe('up');
  });

  it('reports degraded when both checks fail', async () => {
    (prisma.$queryRaw as jest.Mock).mockRejectedValue(new Error('down'));
    redis.ping.mockRejectedValue(new Error('down'));

    const result = await service.check();

    expect(result.status).toBe('degraded');
    expect(result.checks.database.status).toBe('down');
    expect(result.checks.redis.status).toBe('down');
  });
});
