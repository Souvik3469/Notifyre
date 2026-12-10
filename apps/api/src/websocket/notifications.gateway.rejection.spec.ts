import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Socket } from 'socket.io';
import { NotificationsGateway } from './notifications.gateway';

// security-audit.md #10: every rejected widget connection must leave a warn-level line naming
// why, and none of them may contain the token.
const SECRET = 'test-secret-that-is-at-least-32-characters-long';

function connectingSocket(token: string | undefined) {
  return {
    handshake: { auth: { token } },
    data: {},
    join: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn(),
  } as unknown as Socket & { join: jest.Mock; disconnect: jest.Mock };
}

describe('NotificationsGateway connection rejection logging', () => {
  const jwt = new JwtService({ secret: SECRET });
  let gateway: NotificationsGateway;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    gateway = new NotificationsGateway(jwt, {} as never, {} as never);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => warn.mockRestore());

  function loggedLines(): string {
    return warn.mock.calls.map((call) => String(call[0])).join('\n');
  }

  it('logs a missing token', async () => {
    const socket = connectingSocket(undefined);
    await gateway.handleConnection(socket);

    expect(socket.disconnect).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('Widget connection rejected: no token');
  });

  it('logs a bad signature by error name, without the token', async () => {
    const forged = new JwtService({
      secret: 'some-other-secret-at-least-32-characters',
    }).sign({ userId: 'u1', projectId: 'p1' });
    const socket = connectingSocket(forged);
    await gateway.handleConnection(socket);

    expect(socket.disconnect).toHaveBeenCalled();
    expect(socket.join).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      'Widget connection rejected: JsonWebTokenError',
    );
    expect(loggedLines()).not.toContain(forged);
  });

  it('logs an expired token by error name, without the token', async () => {
    const expired = jwt.sign(
      { userId: 'u1', projectId: 'p1' },
      { expiresIn: -10 },
    );
    const socket = connectingSocket(expired);
    await gateway.handleConnection(socket);

    expect(socket.disconnect).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      'Widget connection rejected: TokenExpiredError',
    );
    expect(loggedLines()).not.toContain(expired);
  });

  it('logs a malformed token without echoing it', async () => {
    const garbage = 'not.a.jwt-but-secret-looking-value';
    const socket = connectingSocket(garbage);
    await gateway.handleConnection(socket);

    expect(socket.disconnect).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(loggedLines()).not.toContain(garbage);
  });

  it('logs nothing at warn for a valid token', async () => {
    const socket = connectingSocket(
      jwt.sign({ userId: 'u1', projectId: 'p1' }),
    );
    await gateway.handleConnection(socket);

    expect(socket.disconnect).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
