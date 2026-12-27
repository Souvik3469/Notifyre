import type { Socket } from 'socket.io';
import { NotificationsGateway } from './notifications.gateway';
import { PreferencesService } from '../modules/preferences/preferences.service';

function makeSocket(data: { userId: string; projectId: string }): Socket {
  return { data, emit: jest.fn() } as unknown as Socket;
}

describe('NotificationsGateway', () => {
  let gateway: NotificationsGateway;
  let preferencesService: jest.Mocked<
    Pick<PreferencesService, 'findAll' | 'upsertMany'>
  >;

  beforeEach(() => {
    preferencesService = {
      findAll: jest.fn(),
      upsertMany: jest.fn(),
    };
    gateway = new NotificationsGateway(
      {} as never, // JwtService — not used by these handlers
      {} as never, // Redis — not used by these handlers
      preferencesService as unknown as PreferencesService,
    );
  });

  describe('handleGetPreferences', () => {
    it("emits the caller's own preferences, scoped by the socket's own userId/projectId", async () => {
      const socket = makeSocket({ userId: 'usr_1', projectId: 'proj_1' });
      preferencesService.findAll.mockResolvedValue({
        userId: 'usr_1',
        preferences: [
          {
            notificationType: '*',
            channel: 'email',
            enabled: false,
            frequency: 'INSTANT',
          },
        ],
      });

      await gateway.handleGetPreferences(socket);

      expect(preferencesService.findAll).toHaveBeenCalledWith(
        'proj_1',
        'usr_1',
      );
      expect(socket.emit).toHaveBeenCalledWith('preferences', {
        preferences: [
          {
            notificationType: '*',
            channel: 'email',
            enabled: false,
            frequency: 'INSTANT',
          },
        ],
      });
    });
  });

  describe('handleSetPreferences', () => {
    it("upserts scoped to the socket's own userId/projectId, then echoes the fresh list", async () => {
      const socket = makeSocket({ userId: 'usr_1', projectId: 'proj_1' });
      preferencesService.upsertMany.mockResolvedValue({
        userId: 'usr_1',
        updated: 1,
      });
      preferencesService.findAll.mockResolvedValue({
        userId: 'usr_1',
        preferences: [
          {
            notificationType: '*',
            channel: 'email',
            enabled: false,
            frequency: 'INSTANT',
          },
        ],
      });

      await gateway.handleSetPreferences(socket, {
        preferences: [
          { notificationType: '*', channel: 'email', enabled: false },
        ],
      });

      expect(preferencesService.upsertMany).toHaveBeenCalledWith(
        'proj_1',
        'usr_1',
        {
          preferences: [
            { notificationType: '*', channel: 'email', enabled: false },
          ],
        },
      );
      expect(socket.emit).toHaveBeenCalledWith('preferences', {
        preferences: [
          {
            notificationType: '*',
            channel: 'email',
            enabled: false,
            frequency: 'INSTANT',
          },
        ],
      });
    });

    it('drops malformed entries instead of passing them through to the service', async () => {
      const socket = makeSocket({ userId: 'usr_1', projectId: 'proj_1' });
      preferencesService.upsertMany.mockResolvedValue({
        userId: 'usr_1',
        updated: 1,
      });
      preferencesService.findAll.mockResolvedValue({
        userId: 'usr_1',
        preferences: [],
      });

      await gateway.handleSetPreferences(socket, {
        preferences: [
          { notificationType: '*', channel: 'email', enabled: false }, // valid
          {
            notificationType: '*',
            channel: 'not-a-real-channel',
            enabled: false,
          }, // bad channel
          { notificationType: '', channel: 'email', enabled: true }, // empty type
          { channel: 'email', enabled: true }, // missing notificationType
          null,
          'not-an-object',
        ],
      });

      expect(preferencesService.upsertMany).toHaveBeenCalledWith(
        'proj_1',
        'usr_1',
        {
          preferences: [
            { notificationType: '*', channel: 'email', enabled: false },
          ],
        },
      );
    });

    it('treats a non-array payload as an empty list rather than throwing', async () => {
      const socket = makeSocket({ userId: 'usr_1', projectId: 'proj_1' });
      preferencesService.upsertMany.mockResolvedValue({
        userId: 'usr_1',
        updated: 0,
      });
      preferencesService.findAll.mockResolvedValue({
        userId: 'usr_1',
        preferences: [],
      });

      await gateway.handleSetPreferences(socket, {
        preferences: 'garbage',
      });

      expect(preferencesService.upsertMany).toHaveBeenCalledWith(
        'proj_1',
        'usr_1',
        {
          preferences: [],
        },
      );
    });
  });

  // security-audit.md #16: the same opaque userId exists in many projects, so the room must be
  // project-scoped or one project's widget token receives another project's notifications.
  describe('project isolation of live notifications', () => {
    function makeConnectingSocket(token: string | undefined) {
      return {
        handshake: { auth: { token } },
        data: {},
        join: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn(),
      } as unknown as Socket & { join: jest.Mock; disconnect: jest.Mock };
    }

    function gatewayWithToken(payload: unknown) {
      const jwtService = { verify: jest.fn().mockReturnValue(payload) };
      return new NotificationsGateway(
        jwtService as never,
        {} as never,
        preferencesService as unknown as PreferencesService,
      );
    }

    it("joins a room scoped to the token's projectId as well as its userId", async () => {
      const socket = makeConnectingSocket('tok');
      await gatewayWithToken({
        userId: '1',
        projectId: 'proj_a',
      }).handleConnection(socket);

      expect(socket.join).toHaveBeenCalledWith('room:proj_a:1');
      expect(socket.disconnect).not.toHaveBeenCalled();
    });

    it('disconnects a verified token that carries no projectId', async () => {
      const socket = makeConnectingSocket('tok');
      await gatewayWithToken({ userId: '1' }).handleConnection(socket);

      expect(socket.join).not.toHaveBeenCalled();
      expect(socket.disconnect).toHaveBeenCalled();
    });

    it("forwards a message only to its own project's room for that userId", () => {
      const emit = jest.fn();
      const to = jest.fn().mockReturnValue({ emit });
      gateway.server = { to } as never;

      gateway.forwardToRoom('notify:proj_b:1', JSON.stringify({ id: 'n1' }));

      expect(to).toHaveBeenCalledTimes(1);
      expect(to).toHaveBeenCalledWith('room:proj_b:1');
      expect(emit).toHaveBeenCalledWith('notification', { id: 'n1' });
    });

    it('drops a message on an unscoped (pre-fix format) channel instead of guessing a room', () => {
      const to = jest.fn();
      gateway.server = { to } as never;

      gateway.forwardToRoom('notify:1', JSON.stringify({ id: 'n1' }));

      expect(to).not.toHaveBeenCalled();
    });
  });
});
