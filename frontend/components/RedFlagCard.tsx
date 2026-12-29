import { AlertTriangle, CheckCircle2, Quote } from 'lucide-react'
import { cn } from '@/lib/utils'

export type RedFlagSource = 'model' | 'rule' | 'both'

export type RedFlagCardProps = {
  type: string
  quote: string
  confidence: number
  source: RedFlagSource
  validated: boolean | null
}

const sourceStyles: Record<RedFlagSource, { accent: string; pill: string }> = {
  rule: {
    accent: 'bg-violet-500 shadow-[0_0_8px_rgba(139,92,246,0.6)]',
    pill: 'border-violet-500/20 bg-violet-500/10 text-violet-300',
  },
  model: {
    accent: 'bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.6)]',
    pill: 'border-indigo-500/20 bg-indigo-500/10 text-indigo-300',
  },
  both: {
    accent:
      'bg-gradient-to-b from-teal-400 to-cyan-400 shadow-[0_0_8px_rgba(45,212,191,0.6)]',
    pill: 'border-teal-500/20 bg-teal-500/10 text-teal-300',
  },
}

function formatConfidence(confidence: number) {
  const safeConfidence = Number.isFinite(confidence) ? Math.max(0, confidence) : 0
  const ratio = safeConfidence > 1 ? safeConfidence / 100 : safeConfidence
  return Math.round(Math.min(1, ratio) * 100)
}

export function RedFlagCard({ type, quote, confidence, source, validated }: RedFlagCardProps) {
  const { accent, pill } = sourceStyles[source]

  return (
    <article
      data-slot="red-flag-card"
      data-source={source}
      className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12] hover:bg-white/[0.05]"
    >
      <span aria-hidden="true" className={cn('absolute inset-y-0 left-0 w-[3px]', accent)} />

      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <h4 className="min-w-0 flex-1 truncate text-sm font-medium text-white">{type}</h4>
          <span
            className={cn(
              'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium tracking-wider uppercase',
              pill,
            )}
          >
            {source}
          </span>
        </div>

        <blockquote className="max-w-full overflow-hidden rounded-r-md border-l-2 border-zinc-700 bg-zinc-900/60 px-3 py-2.5 font-mono text-sm break-words break-all text-zinc-300">
          <Quote
            aria-hidden="true"
            className="mr-1.5 inline size-3.5 align-[-2px] text-zinc-500"
          />
          {quote}
        </blockquote>

        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs text-zinc-500">
            Confidence {formatConfidence(confidence)}%
          </span>
          {validated === true ? (
            <span className="flex items-center gap-1 text-xs text-emerald-400">
              <CheckCircle2 aria-hidden="true" className="size-3.5" />
              Verified in source
            </span>
          ) : null}
          {validated === null ? (
            <span className="text-xs text-amber-400">Unverified · image input only</span>
          ) : null}
        </div>

        {validated === false ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-300"
          >
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <p>Quote NOT found in source — model may have fabricated</p>
          </div>
        ) : null}
      </div>
    </article>
  )
}
