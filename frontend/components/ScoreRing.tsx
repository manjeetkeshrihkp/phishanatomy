'use client'

import { useEffect, useId } from 'react'
import { animate, motion, useMotionValue, useReducedMotion } from 'framer-motion'
import { RiskBadge, type RiskLevel } from '@/components/RiskBadge'

const VIEWBOX_SIZE = 200
const CENTER = VIEWBOX_SIZE / 2
const STROKE_WIDTH = 10
const RADIUS = CENTER - STROKE_WIDTH / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const levelGradients: Record<RiskLevel, { from: string; to: string }> = {
  HIGH: { from: '#ef4444', to: '#f97316' },
  MEDIUM: { from: '#f59e0b', to: '#eab308' },
  LOW: { from: '#10b981', to: '#22c55e' },
}

type ScoreRingProps = {
  score: number
  level: RiskLevel
  size?: number
}

function clampScore(score: number) {
  return Number.isFinite(score) ? Math.min(1, Math.max(0, score)) : 0
}

export function ScoreRing({ score, level, size = 180 }: ScoreRingProps) {
  const gradientId = `score-ring-${useId().replace(/:/g, '')}`
  const clampedScore = clampScore(score)
  const dashOffset = useMotionValue(CIRCUMFERENCE)
  const prefersReducedMotion = useReducedMotion()
  const { from, to } = levelGradients[level]

  useEffect(() => {
    const target = CIRCUMFERENCE * (1 - clampedScore)
    if (prefersReducedMotion) {
      dashOffset.set(target)
      return
    }
    const controls = animate(dashOffset, target, { duration: 1.2, ease: 'easeOut' })
    return () => controls.stop()
  }, [clampedScore, dashOffset, prefersReducedMotion])

  return (
    <div
      role="img"
      aria-label={`Threat score ${clampedScore.toFixed(2)}, ${level.toLowerCase()} risk`}
      className="relative shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
        className="size-full overflow-visible"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={from} />
            <stop offset="100%" stopColor={to} />
          </linearGradient>
        </defs>

        <motion.circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          transform={`rotate(-90 ${CENTER} ${CENTER})`}
          style={{ strokeDashoffset: dashOffset }}
          className="pointer-events-none opacity-30 blur-md"
          aria-hidden="true"
        />

        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE_WIDTH}
          className="stroke-zinc-800"
        />

        <motion.circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          transform={`rotate(-90 ${CENTER} ${CENTER})`}
          style={{ strokeDashoffset: dashOffset }}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-3xl leading-none font-bold text-white">
          {clampedScore.toFixed(2)}
        </span>
        <span className="mt-1 text-[10px] leading-none tracking-widest text-zinc-500 uppercase">
          THREAT SCORE
        </span>
        <RiskBadge
          level={level}
          score={clampedScore}
          size="sm"
          className="mt-1.5 origin-center scale-[0.85]"
        />
      </div>
    </div>
  )
}

export type { ScoreRingProps }
