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
        preferences: 'garbage' as never,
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
});
