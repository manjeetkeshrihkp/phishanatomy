'use client'

import { motion, type Variants } from 'framer-motion'
import { AlertTriangle, Sparkles } from 'lucide-react'
import { defaultTransition } from '@/lib/motion'
import { cn } from '@/lib/utils'

type ScoreBreakdownProps = {
  modelScore: number
  ruleScore: number
  finalScore: number
  disagreement: boolean
  mlPhishingProb?: number | null
  mlSpamProb?: number | null
  mlLegitimateProb?: number | null
  mlTopClass?: string | null
  binarySpamScore?: number | null
}

const barsContainerVariants: Variants = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.12, delayChildren: 0.1 },
  },
}

const barVariants: Variants = {
  hidden: { width: 0 },
  visible: (width: number) => ({
    width: `${width}%`,
    transition: { duration: 0.8, ease: 'easeOut' },
  }),
}

function clampScore(score: number) {
  return Number.isFinite(score) ? Math.min(1, Math.max(0, score)) : 0
}

export function ScoreBreakdown({
  modelScore,
  ruleScore,
  finalScore,
  disagreement,
  mlPhishingProb,
  mlSpamProb,
  mlLegitimateProb,
  mlTopClass,
  binarySpamScore,
}: ScoreBreakdownProps) {
  const rows = [
    {
      label: 'Gemma 4 model',
      value: clampScore(modelScore),
      labelClassName: 'text-zinc-400',
      valueClassName: 'text-zinc-300',
      barClassName: 'bg-gradient-to-r from-indigo-500 to-indigo-400',
    },
    {
      label: 'Rule engine',
      value: clampScore(ruleScore),
      labelClassName: 'text-zinc-400',
      valueClassName: 'text-zinc-300',
      barClassName: 'bg-gradient-to-r from-violet-500 to-violet-400',
    },
    {
      label: 'Final score',
      value: clampScore(finalScore),
      labelClassName: 'font-medium text-zinc-200',
      valueClassName: 'font-bold text-white',
      barClassName: 'bg-gradient-to-r from-white to-zinc-400',
    },
  ]

  return (
    <div className="flex w-full flex-col gap-5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs tracking-widest text-zinc-500 uppercase">SCORE FUSION</h3>
        <Sparkles aria-hidden="true" className="size-4 text-indigo-400" />
      </div>

      <motion.div
        variants={barsContainerVariants}
        initial="hidden"
        animate="visible"
        className="flex flex-col gap-4"
      >
        {rows.map((row) => {
          const width = clampScore(row.value) * 100

          return (
            <div key={row.label} className="flex items-center gap-3">
              <span className={cn('w-28 shrink-0 text-sm', row.labelClassName)}>
                {row.label}
              </span>
              <div
                role="progressbar"
                aria-label={row.label}
                aria-valuemin={0}
                aria-valuemax={1}
                aria-valuenow={clampScore(row.value)}
                className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-800/80"
              >
                <motion.div
                  variants={barVariants}
                  custom={width}
                  className={cn('h-full rounded-full', row.barClassName)}
                />
              </div>
              <span
                className={cn(
                  'w-12 shrink-0 text-right font-mono text-sm tabular-nums',
                  row.valueClassName,
                )}
              >
                {clampScore(row.value).toFixed(2)}
              </span>
            </div>
          )
        })}
      </motion.div>

      <code className="w-fit rounded-md border border-white/5 bg-zinc-900/50 px-3 py-1.5 font-mono text-xs text-zinc-400">
        final = 0.6 × model + 0.4 × rules
      </code>

      <div>
        <h4 className="mb-3 text-[10px] tracking-widest text-zinc-500 uppercase">
          ML CLASSIFIER (3-CLASS · KAGGLE)
        </h4>
        <div className="grid grid-cols-3 gap-2">
          {[
            {
              key: 'phishing',
              label: 'PHISHING',
              prob: mlPhishingProb,
              pillClassName: 'bg-red-500/10 border border-red-500/30 text-red-300',
              ringClassName: 'ring-2 ring-offset-2 ring-offset-zinc-950 ring-red-500/50',
            },
            {
              key: 'spam',
              label: 'SPAM',
              prob: mlSpamProb,
              pillClassName: 'bg-amber-500/10 border border-amber-500/30 text-amber-300',
              ringClassName: 'ring-2 ring-offset-2 ring-offset-zinc-950 ring-amber-500/50',
            },
            {
              key: 'legitimate',
              label: 'LEGITIMATE',
              prob: mlLegitimateProb,
              pillClassName: 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300',
              ringClassName: 'ring-2 ring-offset-2 ring-offset-zinc-950 ring-emerald-500/50',
            },
          ].map((item) => {
            const hasProb = item.prob !== null && item.prob !== undefined && Number.isFinite(item.prob)
            const isTop = mlTopClass === item.key

            return (
              <div
                key={item.key}
                className={cn(
                  'rounded-xl p-3 text-center',
                  item.pillClassName,
                  isTop && item.ringClassName,
                )}
              >
                <div className={cn('font-mono text-lg font-bold', !hasProb && 'text-zinc-500')}>
                  {hasProb ? `${Math.round((item.prob as number) * 100)}%` : '—'}
                </div>
                <div className="text-[10px] tracking-widest uppercase opacity-80">
                  {item.label}
                </div>
              </div>
            )
          })}
        </div>
        <p className="mt-2 text-[10px] text-zinc-500 italic">
          Independent statistical signal · not in fusion formula
        </p>
      </div>

      <div>
        <h4 className="mb-2 text-[10px] tracking-widest text-zinc-500 uppercase">
          BINARY SPAM (LinearSVC · KAGGLE)
        </h4>
        <div className="flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800/80">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-400"
              style={{ width: `${(binarySpamScore ?? 0) * 100}%` }}
            />
          </div>
          <span className="font-mono text-xs text-zinc-300">
            {binarySpamScore != null ? binarySpamScore.toFixed(2) : '—'}
          </span>
        </div>
        <p className="mt-1 text-[10px] text-zinc-500 italic">
          Independent binary spam signal · not in fusion
        </p>
      </div>

      {disagreement ? (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={defaultTransition}
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-sm text-amber-300"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-400" />
          <p>Model and rules disagree by &gt;0.4 — see flags for evidence</p>
        </motion.div>
      ) : null}
    </div>
  )
}

export type { ScoreBreakdownProps }
