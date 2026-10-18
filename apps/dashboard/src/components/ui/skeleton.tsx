import { cn } from '@/lib/cn'

/**
 * A loading placeholder. Announced as busy so assistive technology says
 * "loading" rather than reading out an empty region. The pulse is a transition
 * on a loading state, not decoration, so it is exempt from the landing page's
 * one-motion-moment rule — and index.css stills it under reduced motion.
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading">
      <div className={cn('h-4 w-full animate-pulse rounded-[var(--radius-chip)] bg-muted', className)} />
    </div>
  )
}

export function SkeletonRows({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className={cn('space-y-2.5', className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          data-skeleton-row
          className="h-11 w-full animate-pulse rounded-[var(--radius-chip)] bg-muted"
          style={{ animationDelay: `${i * 80}ms` }}
        />
      ))}
    </div>
  )
}
