'use client'

import { cva } from 'class-variance-authority'
import { motion, type HTMLMotionProps } from 'framer-motion'
import { AlertCircle, AlertTriangle, ShieldCheck, type LucideIcon } from 'lucide-react'
import { defaultTransition } from '@/lib/motion'
import { cn } from '@/lib/utils'

export type RiskLevel = 'HIGH' | 'MEDIUM' | 'LOW'
type RiskBadgeSize = 'sm' | 'md' | 'lg'

type LevelStyle = {
  icon: LucideIcon
  pill: string
  iconClassName: string
  dotClassName?: string
}

const levelStyles: Record<RiskLevel, LevelStyle> = {
  HIGH: {
    icon: AlertTriangle,
    pill: 'border-red-500/40 bg-gradient-to-br from-red-500/20 to-red-600/10 text-red-100 shadow-[0_0_20px_rgba(239,68,68,0.3)]',
    iconClassName: 'text-red-400',
    dotClassName: 'animate-pulse bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]',
  },
  MEDIUM: {
    icon: AlertCircle,
    pill: 'border-amber-400/40 bg-gradient-to-br from-amber-400/20 to-amber-500/10 text-amber-100 shadow-[0_0_20px_rgba(251,191,36,0.3)]',
    iconClassName: 'text-amber-400',
    dotClassName: 'animate-pulse bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]',
  },
  LOW: {
    icon: ShieldCheck,
    pill: 'border-emerald-500/40 bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.3)]',
    iconClassName: 'text-emerald-400',
  },
}

const sizeStyles: Record<RiskBadgeSize, { icon: string; dot: string }> = {
  sm: { icon: 'size-3.5', dot: 'size-1.5' },
  md: { icon: 'size-4', dot: 'size-2' },
  lg: { icon: 'size-5', dot: 'size-2.5' },
}

const riskBadgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center rounded-full border whitespace-nowrap backdrop-blur-xl select-none',
  {
    variants: {
      size: {
        sm: 'h-7 gap-1.5 px-3 text-xs',
        md: 'h-9 gap-2 px-4 text-sm',
        lg: 'h-14 gap-2.5 px-6 text-base',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  },
)

export type RiskBadgeProps = Omit<HTMLMotionProps<'span'>, 'children'> & {
  level: RiskLevel
  score: number
  size?: RiskBadgeSize
}

function formatScore(score: number) {
  const safeScore = Number.isFinite(score) ? Math.min(1, Math.max(0, score)) : 0
  return safeScore.toFixed(2)
}

export function RiskBadge({ level, score, size = 'md', className, ...props }: RiskBadgeProps) {
  const { icon: Icon, pill, iconClassName, dotClassName } = levelStyles[level]
  const sizing = sizeStyles[size]

  return (
    <motion.span
      data-slot="risk-badge"
      data-level={level}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={defaultTransition}
      className={cn(riskBadgeVariants({ size }), pill, className)}
      {...props}
    >
      {dotClassName ? (
        <span
          aria-hidden="true"
          className={cn('shrink-0 rounded-full', sizing.dot, dotClassName)}
        />
      ) : null}
      <Icon aria-hidden="true" className={cn('shrink-0', sizing.icon, iconClassName)} />
      <span className="font-bold tracking-wider uppercase">{level}</span>{' '}
      <span aria-hidden="true" className="h-[0.9em] w-px shrink-0 bg-white/20" />{' '}
      <span className="font-mono text-white/70 tabular-nums">{formatScore(score)}</span>
    </motion.span>
  )
}

export { riskBadgeVariants }
