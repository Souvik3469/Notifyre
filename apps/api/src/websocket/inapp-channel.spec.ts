import { inappChannel, parseInappChannel, widgetRoom } from './inapp-channel';

const PROJECT_ID = '3f1c2a9e-8b7d-4c6e-9a5f-1b2c3d4e5f60';

describe('inapp-channel', () => {
  it('round-trips projectId and userId through the channel name', () => {
    expect(parseInappChannel(inappChannel(PROJECT_ID, 'usr_1'))).toEqual({
      projectId: PROJECT_ID,
      userId: 'usr_1',
    });
  });

  it('keeps colons inside a userId intact', () => {
    expect(
      parseInappChannel(inappChannel(PROJECT_ID, 'tenant:42:alice')),
    ).toEqual({ projectId: PROJECT_ID, userId: 'tenant:42:alice' });
  });

  it.each([
    ['an unscoped pre-fix channel', 'notify:usr_1'],
    ['a missing userId', `notify:${PROJECT_ID}:`],
    ['a missing projectId', 'notify::usr_1'],
    ['a foreign prefix', `other:${PROJECT_ID}:usr_1`],
  ])('rejects %s', (_label, channel) => {
    expect(parseInappChannel(channel)).toBeNull();
  });

  it('gives the same userId in two projects two different rooms', () => {
    expect(widgetRoom('proj_a', '1')).not.toBe(widgetRoom('proj_b', '1'));
  });
});
