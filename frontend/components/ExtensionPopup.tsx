'use client'

import { ExternalLink, Scan, ShieldCheck } from 'lucide-react'
import type { RedFlagCardProps } from '@/components/RedFlagCard'
import { RiskBadge, type RiskLevel } from '@/components/RiskBadge'
import { cn } from '@/lib/utils'

export type ExtensionStatus = 'idle' | 'scanning' | 'done'

export type ExtensionRedFlag = Pick<RedFlagCardProps, 'type' | 'quote' | 'source'>

export type ExtensionPopupReport = {
  risk_badge: RiskLevel
  final_score: number
  red_flags: ExtensionRedFlag[]
}

export type ExtensionPopupProps = {
  status: ExtensionStatus
  report?: ExtensionPopupReport
  onScan: () => void
}

const sourcePillStyles: Record<ExtensionRedFlag['source'], string> = {
  model: 'border-indigo-500/20 bg-indigo-500/10 text-indigo-300',
  rule: 'border-violet-500/20 bg-violet-500/10 text-violet-300',
  both: 'border-teal-500/20 bg-teal-500/10 text-teal-300',
}

function CompactRedFlag({ flag }: { flag: ExtensionRedFlag }) {
  return (
    <div className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-1.5">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs font-medium text-white">{flag.type}</p>
        <span
          className={cn(
            'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium tracking-wider uppercase',
            sourcePillStyles[flag.source],
          )}
        >
          {flag.source}
        </span>
      </div>
      <p className="mt-1 truncate font-mono text-xs leading-4 text-zinc-400">{flag.quote}</p>
    </div>
  )
}

export function ExtensionPopup({ status, report, onScan }: ExtensionPopupProps) {
  const isScanning = status === 'scanning'
  const showDone = status === 'done' && Boolean(report)

  return (
    <div className="relative flex h-[420px] w-[500px] flex-col overflow-hidden bg-zinc-950">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:24px_24px]" />
        <div className="absolute -top-24 -left-24 h-64 w-64 rounded-full bg-indigo-500/15 blur-[80px]" />
        <div className="absolute -top-20 right-0 h-56 w-56 rounded-full bg-violet-500/10 blur-[80px]" />
      </div>

      <header className="relative z-10 flex h-14 shrink-0 items-center gap-2 border-b border-white/[0.08] px-4">
        <span className="flex size-6 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-500/20">
          <ShieldCheck aria-hidden="true" className="size-3.5" />
        </span>
        <span className="text-sm font-medium text-white">PhishAnatomy</span>
        <span
          className={cn(
            'ml-auto inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium tracking-wider uppercase',
            isScanning
              ? 'border-indigo-500/20 bg-indigo-500/10 text-indigo-300'
              : 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'size-1.5 rounded-full',
              isScanning
                ? 'animate-pulse bg-indigo-400 shadow-[0_0_8px_rgba(99,102,241,0.8)]'
                : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]',
            )}
          />
          {isScanning ? 'SCANNING' : 'READY'}
        </span>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-3 p-4">
        {isScanning ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3">
            <span className="relative flex size-4 items-center justify-center">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-indigo-500/40" />
              <span className="relative inline-flex size-4 animate-pulse rounded-full bg-indigo-500 shadow-[0_0_20px_rgba(99,102,241,0.8)]" />
            </span>
            <p className="text-sm text-zinc-300">Gemma 4 is analyzing...</p>
          </div>
        ) : showDone && report ? (
          <>
            <RiskBadge
              level={report.risk_badge}
              score={report.final_score}
              size="md"
              className="w-full"
            />

            <div className="flex max-h-[180px] flex-col gap-1.5 overflow-y-auto pr-0.5">
              {report.red_flags.slice(0, 3).map((flag, index) => (
                <CompactRedFlag key={`${flag.type}-${index}`} flag={flag} />
              ))}
            </div>

            <a
              href="#full-report"
              className="mt-auto text-center text-xs text-indigo-400 transition-colors hover:text-indigo-300"
            >
              View full report →
            </a>
          </>
        ) : (
          <div className="flex flex-1 flex-col justify-center gap-3">
            <button
              type="button"
              onClick={onScan}
              className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-indigo-500 to-violet-500 text-sm font-medium text-white shadow-lg shadow-indigo-500/25 transition-shadow hover:shadow-indigo-500/40 focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none"
            >
              <Scan aria-hidden="true" className="size-4" />
              Scan this email
            </button>
            <p className="text-center text-[11px] leading-relaxed text-zinc-500">
              Reads the open Gmail message. Never sends data anywhere except your local backend.
            </p>
          </div>
        )}
      </div>

      <footer className="relative z-10 flex h-8 shrink-0 items-center justify-center gap-1 border-t border-white/[0.08] text-[10px] text-zinc-600">
        Powered by Gemma 4 · Local analysis
        <ExternalLink aria-hidden="true" className="size-3" />
      </footer>
    </div>
  )
}
