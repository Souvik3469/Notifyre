import type { ChannelType, PreferenceEntry } from './types'

type Listener = () => void

/**
 * Holds the raw preference-rule list from the server, but only exposes it through a
 * per-channel wildcard ('*') lens — that's the only granularity the embedded widget's
 * preference center edits. A channel with no explicit '*' rule is enabled by default,
 * matching routing.service.ts's own read-side default.
 */
export class PreferencesStore {
  private preferences: PreferenceEntry[] = []
  private readonly listeners = new Set<Listener>()

  setAll(preferences: PreferenceEntry[]): void {
    this.preferences = preferences
    this.emit()
  }

  isChannelEnabled(channel: ChannelType): boolean {
    const rule = this.preferences.find((p) => p.notificationType === '*' && p.channel === channel)
    return rule ? rule.enabled : true
  }

  /** Returns the full updated list, ready to send straight back to the server. */
  setChannelEnabled(channel: ChannelType, enabled: boolean): PreferenceEntry[] {
    const others = this.preferences.filter((p) => !(p.notificationType === '*' && p.channel === channel))
    this.preferences = [...others, { notificationType: '*', channel, enabled }]
    this.emit()
    return this.preferences
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }
}
