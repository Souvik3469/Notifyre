// Every live in-app key carries the projectId, not just the userId. userId is an opaque string each
// customer picks ("1", "user_123", an email), so the same value exists in many projects — keyed by
// userId alone, a widget token minted in one project received every other project's notifications
// for that userId (security-audit.md #16).

const CHANNEL_PREFIX = 'notify:';

export const INAPP_CHANNEL_PATTERN = `${CHANNEL_PREFIX}*`;

export interface InappTarget {
  projectId: string;
  userId: string;
}

export function inappChannel(projectId: string, userId: string): string {
  return `${CHANNEL_PREFIX}${projectId}:${userId}`;
}

/**
 * projectId is a UUID (no colons), so the first colon after the prefix is the separator — userId
 * may itself contain colons. Returns null for anything not in this format (e.g. a message published
 * by a pre-fix build mid-deploy), which the caller drops rather than guessing a room for.
 */
export function parseInappChannel(channel: string): InappTarget | null {
  if (!channel.startsWith(CHANNEL_PREFIX)) return null;
  const rest = channel.slice(CHANNEL_PREFIX.length);
  const separator = rest.indexOf(':');
  if (separator <= 0 || separator === rest.length - 1) return null;
  return {
    projectId: rest.slice(0, separator),
    userId: rest.slice(separator + 1),
  };
}

export function widgetRoom(projectId: string, userId: string): string {
  return `room:${projectId}:${userId}`;
}
