/**
 * The delivery path, drawn out: API call → queue → dedup → preferences → fan-out,
 * with leader lines calling out what happens where.
 *
 * Two renderings of the same content. The drawing is the desktop form; below the
 * md breakpoint it would be unreadable, so a stacked list carries the identical
 * stages and annotations. `display:none` already keeps the inactive one out of
 * the accessibility tree, so neither needs aria-hidden — and marking the stacked
 * list hidden would leave a screen-reader user on a phone with nothing at all,
 * since the drawing is the form that is display:none there.
 */

const STAGES = [
  { key: 'intake', title: 'API call', sub: 'POST /v1/notifications' },
  { key: 'queue', title: 'Queue', sub: 'durable, retried' },
  { key: 'dedup', title: 'Dedup', sub: 'idempotency key' },
  { key: 'prefs', title: 'Preferences', sub: 'per user, per type' },
]

const ENDPOINTS = [
  { title: 'Email', sub: 'delivered', colour: 'var(--channel-email)' },
  { title: 'In-app bell', sub: 'websocket, live', colour: 'var(--channel-inapp)' },
  { title: 'Digest', sub: 'batched for the next summary', colour: 'var(--channel-digest)' },
]

const ANNOTATIONS = [
  {
    stage: 'API call',
    head: 'Returns before anything sends',
    body: 'Your request finishes as soon as the job is durable.',
  },
  {
    stage: 'Dedup',
    head: 'A repeat stops here',
    body: 'Not in four identical inboxes.',
  },
  {
    stage: 'Preferences',
    head: 'Asked before sending',
    body: 'Channel off, or held for the digest.',
  },
]

function Drawing() {
  return (
    <div data-schematic="drawing" className="hidden md:block">
      <svg
        viewBox="0 0 1100 400"
        className="h-auto w-full overflow-visible"
        role="img"
        aria-label="The delivery path: an API call enters a durable queue, passes a dedup check and a preferences check, then fans out to email, the in-app bell, and a batched digest"
      >
        <defs>
          <marker id="nf-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 1 L7 4 L0 7 z" fill="var(--accent)" />
          </marker>
        </defs>

        {STAGES.map((stage, i) => (
          <g key={stage.key}>
            <rect
              x={i * 196}
              y="150"
              width="150"
              height="62"
              rx="10"
              fill="var(--surface)"
              stroke={i === 0 ? 'var(--border-strong)' : 'var(--border)'}
            />
            <text x={i * 196 + 16} y="178" className="text-[13px] font-medium" fill="var(--foreground)">
              {stage.title}
            </text>
            <text x={i * 196 + 16} y="196" className="font-mono text-[10.5px]" fill="var(--muted-foreground)">
              {stage.sub}
            </text>
            {i < STAGES.length - 1 && (
              <path
                d={`M${i * 196 + 150} 181 L${(i + 1) * 196 - 5} 181`}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="1.4"
                markerEnd="url(#nf-arrow)"
              />
            )}
          </g>
        ))}

        {ENDPOINTS.map((endpoint, i) => {
          const y = 70 + i * 80
          return (
            <g key={endpoint.title}>
              <path
                d={`M738 181 C 810 181, 810 ${y + 31}, 875 ${y + 31}`}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="1.4"
                markerEnd="url(#nf-arrow)"
              />
              <rect x="880" y={y} width="200" height="62" rx="10" fill="var(--surface)" stroke="var(--border)" />
              <circle cx="900" cy={y + 31} r="3.5" fill={endpoint.colour} />
              <text x="916" y={y + 28} className="text-[13px] font-medium" fill="var(--foreground)">
                {endpoint.title}
              </text>
              <text x="916" y={y + 46} className="font-mono text-[10.5px]" fill="var(--muted-foreground)">
                {endpoint.sub}
              </text>
            </g>
          )
        })}

        {[
          { x: 75, dir: -1, yEnd: 92, textY: 89, a: ANNOTATIONS[0] },
          { x: 467, dir: 1, yEnd: 318, textY: 315, a: ANNOTATIONS[1] },
          { x: 663, dir: -1, yEnd: 42, textY: 39, a: ANNOTATIONS[2] },
        ].map(({ x, dir, yEnd, textY, a }) => (
          <g key={a.head}>
            <path
              d={`M${x} ${dir === -1 ? 150 : 212} L${x} ${yEnd} L${x + 85} ${yEnd}`}
              fill="none"
              stroke="var(--channel-digest)"
              strokeWidth="1"
            />
            <circle cx={x} cy={dir === -1 ? 150 : 212} r="2.5" fill="var(--channel-digest)" />
            <text x={x + 93} y={textY} className="font-mono text-[11.5px]" fill="var(--channel-digest)">
              {a.head}
            </text>
            <text x={x + 93} y={textY + 16} className="font-mono text-[10.5px]" fill="var(--muted-foreground)">
              {a.body}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

function Stacked() {
  return (
    <ol data-schematic="stacked" className="md:hidden">
      {STAGES.concat(ENDPOINTS.map((e) => ({ key: e.title, title: e.title, sub: e.sub }))).map((stage) => {
        const annotation = ANNOTATIONS.find((a) => a.stage === stage.title)
        return (
          <li key={stage.key} className="border-l border-border pb-6 pl-5 last:pb-0">
            <p className="text-sm font-medium text-foreground">{stage.title}</p>
            <p className="font-mono text-xs text-muted-foreground">{stage.sub}</p>
            {annotation && (
              <p className="mt-2 font-mono text-xs text-[var(--channel-digest)]">
                {annotation.head}
                <span className="block text-muted-foreground">{annotation.body}</span>
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function Schematic() {
  return (
    <section id="schematic" className="border-t border-border">
      <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
        <h2 className="max-w-[18ch] text-2xl leading-tight font-semibold tracking-[var(--tracking-display)] text-foreground sm:text-3xl">
          Notification delivery, drawn out in full
        </h2>
        <p className="mt-4 max-w-[52ch] text-[15px] leading-relaxed text-muted-foreground">
          Most teams build this twice: once badly, then again after the duplicate-email incident.
          This is the whole path, behind one API call.
        </p>
        <div className="mt-12">
          <Drawing />
          <Stacked />
        </div>
      </div>
    </section>
  )
}
