import { InAppProvider } from './inapp.provider';
import type { SendPayload } from './provider.interface';

function makeRedis() {
  return { publish: jest.fn().mockResolvedValue(1) };
}

function makePayload(overrides: Partial<SendPayload> = {}): SendPayload {
  return {
    notificationId: 'notif_1',
    projectId: 'proj_1',
    userId: 'usr_1',
    type: 'order.shipped',
    data: {},
    ...overrides,
  } as SendPayload;
}

describe('InAppProvider', () => {
  it("publishes the resolved title/body/actionUrl to the user's Redis channel", async () => {
    const redis = makeRedis();
    const provider = new InAppProvider(redis as never);

    await provider.send(
      makePayload({
        data: {
          inappTitle: 'Shipped',
          inappBody: 'On its way',
          inappActionUrl: 'https://track.example.com',
        },
      }),
    );

    expect(redis.publish).toHaveBeenCalledTimes(1);
    const [channel, message] = redis.publish.mock.calls[0];
    expect(channel).toBe('notify:proj_1:usr_1');
    expect(JSON.parse(message)).toMatchObject({
      title: 'Shipped',
      body: 'On its way',
      actionUrl: 'https://track.example.com',
    });
  });

  it('publishes the same userId in two projects to two different channels', async () => {
    const redis = makeRedis();
    const provider = new InAppProvider(redis as never);

    await provider.send(makePayload({ projectId: 'proj_a', userId: '1' }));
    await provider.send(makePayload({ projectId: 'proj_b', userId: '1' }));

    expect(redis.publish.mock.calls.map(([channel]) => channel)).toEqual([
      'notify:proj_a:1',
      'notify:proj_b:1',
    ]);
  });

  it('drops a javascript: actionUrl instead of forwarding it to the widget', async () => {
    const redis = makeRedis();
    const provider = new InAppProvider(redis as never);

    await provider.send(
      makePayload({ data: { inappActionUrl: 'javascript:alert(1)' } }),
    );

    const message = JSON.parse(redis.publish.mock.calls[0][1]);
    expect(message.actionUrl).toBeUndefined();
  });

  it('drops a data: actionUrl', async () => {
    const redis = makeRedis();
    const provider = new InAppProvider(redis as never);

    await provider.send(
      makePayload({
        data: { inappActionUrl: 'data:text/html,<script>alert(1)</script>' },
      }),
    );

    const message = JSON.parse(redis.publish.mock.calls[0][1]);
    expect(message.actionUrl).toBeUndefined();
  });

  it('falls back to the notification type when no title is given', async () => {
    const redis = makeRedis();
    const provider = new InAppProvider(redis as never);

    await provider.send(makePayload({ type: 'order.shipped', data: {} }));

    const message = JSON.parse(redis.publish.mock.calls[0][1]);
    expect(message.title).toBe('order.shipped');
  });
});
