import { CircleSlash, Repeat, ShieldCheck } from 'lucide-react'

/**
 * The MCP server, shown the way an agent actually experiences it: the opt-out
 * case, where the honest answer is "it wasn't delivered, and that's correct".
 *
 * The tool results are abridged from the real text in packages/mcp/src/tools —
 * if that wording changes, change it here too. The session is labelled as an
 * example, same as the delivery log above.
 */

const POINTS = [
  {
    icon: CircleSlash,
    title: 'Errors that say what to do next',
    description: 'Every failure tells the agent why it happened and whether retrying will help.',
  },
  {
    icon: Repeat,
    title: 'Safe to retry',
    description:
      'Every send carries an idempotency key, derived automatically when the agent omits one, so a repeated call is caught as a duplicate.',
  },
  {
    icon: ShieldCheck,
    title: 'Opt-outs are respected',
    description:
      'No tool can force a channel past a user’s preference, and the agent is told to report an opt-out rather than undo it.',
  },
]

type Turn =
  | { kind: 'user' | 'agent'; text: string }
  | { kind: 'call'; tool: string; args: string }
  | { kind: 'result'; text: string }

const SESSION: Turn[] = [
  { kind: 'user', text: 'Tell demo-2 their build finished, then check it arrived.' },
  { kind: 'call', tool: 'send_notification', args: '{ userId: "demo-2", type: "build.finished", … }' },
  {
    kind: 'result',
    text: 'Accepted for delivery with status "queued". Acceptance is not proof the recipient received it. Do not send it again.',
  },
  { kind: 'call', tool: 'get_notification', args: '{ notificationId: "…" }' },
  {
    kind: 'result',
    text: 'Status "failed". No channel was attempted — the recipient has opted out. Do NOT call update_user_preferences to get the message through.',
  },
  {
    kind: 'agent',
    text: "It wasn't delivered: demo-2 has turned off in-app notifications. I've left their preference as it is.",
  },
]

function SessionTurn({ turn }: { turn: Turn }) {
  if (turn.kind === 'call') {
    return (
      <li className="font-mono text-xs leading-relaxed">
        <span className="text-accent">→ {turn.tool}</span>{' '}
        <span className="text-muted-foreground">{turn.args}</span>
      </li>
    )
  }
  if (turn.kind === 'result') {
    return (
      <li className="border-l-2 border-border pl-3 font-mono text-xs leading-relaxed text-muted-foreground">
        {turn.text}
      </li>
    )
  }
  return (
    <li className="text-sm leading-relaxed text-foreground">
      <span className="mr-2 font-mono text-xs text-muted-foreground">{turn.kind === 'user' ? 'You' : 'Agent'}</span>
      {turn.text}
    </li>
  )
}

export function AgentsSection() {
  return (
    <section id="agents" className="border-t border-border">
      <div className="mx-auto grid max-w-6xl items-start gap-12 px-6 py-16 md:grid-cols-[0.85fr_1.15fr] md:py-20">
        <div>
          <p className="mb-3 font-mono text-xs text-accent">MCP server</p>
          <h2 className="max-w-[18ch] text-2xl leading-tight font-semibold tracking-[var(--tracking-display)] text-foreground sm:text-3xl">
            Your AI agent can send them too
          </h2>
          <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
            Notifyre ships a Model Context Protocol server. Claude and other MCP clients get eight
            tools to send notifications, check delivery, manage preferences and read analytics —
            running locally, with your own API key.
          </p>

          <ul className="mt-8 space-y-5">
            {POINTS.map((point) => (
              <li key={point.title} className="flex gap-3">
                <point.icon className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
                <div>
                  <h3 className="text-[15px] font-semibold tracking-tight text-foreground">{point.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{point.description}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="overflow-hidden rounded-[var(--radius-panel)] border border-border">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted px-4 py-3">
            <p className="text-sm font-semibold text-foreground">Agent session</p>
            <p className="rounded-[var(--radius-chip)] border border-border px-2 py-0.5 font-mono text-xs text-muted-foreground">
              Example
            </p>
          </div>
          <ol className="space-y-4 bg-surface p-6">
            {SESSION.map((turn, i) => (
              <SessionTurn key={i} turn={turn} />
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
