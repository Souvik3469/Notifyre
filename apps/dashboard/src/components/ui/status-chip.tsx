import { cn } from '@/lib/cn'

/**
 * A delivery-state chip: dot plus the raw status string, in the state's colour.
 *
 * Owns the status→colour mapping for the whole app. Any status the API adds that
 * this map does not know still renders its own text in the neutral treatment,
 * because an operator reading a delivery log needs to see the unfamiliar value,
 * not an empty cell.
 */

const STATE_CLASSES: Record<string, string> = {
  queued: 'text-state-queued border-state-queued/35',
  batched: 'text-state-queued border-state-queued/35',
  suppressed: 'text-state-queued border-state-queued/35',
  sending: 'text-state-sending border-state-sending/35',
  retrying: 'text-state-sending border-state-sending/35',
  delivered: 'text-state-delivered border-state-delivered/35',
  partially_delivered: 'text-state-sending border-state-sending/35',
  failed: 'text-state-failed border-state-failed/35',
}

const NEUTRAL = 'text-muted-foreground border-border'

export function StatusChip({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[var(--radius-chip)] border px-2 py-0.5',
        'font-mono text-xs whitespace-nowrap',
        STATE_CLASSES[status] ?? NEUTRAL,
        className,
      )}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden />
      {status}
    </span>
  )
}
