import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export type BadgeVariant = 'success' | 'danger' | 'warning' | 'info' | 'neutral'
type BadgeSize = 'sm' | 'md'

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  success: 'border border-state-delivered/35 text-state-delivered',
  danger: 'border border-state-failed/35 text-state-failed',
  warning: 'border border-state-sending/35 text-state-sending',
  info: 'border border-accent/35 text-accent',
  neutral: 'border border-border text-muted-foreground',
}

const SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: 'px-2 py-0.5 text-xs',
  md: 'block px-4 py-3 text-sm',
}

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
  size?: BadgeSize
}

export function Badge({ variant = 'neutral', size = 'sm', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn('inline-flex items-center rounded-[var(--radius-chip)] font-medium', VARIANT_CLASSES[variant], SIZE_CLASSES[size], className)}
      {...props}
    />
  )
}
