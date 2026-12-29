'use client'

import { Download, Info, ShieldCheck } from 'lucide-react'

type SafetyStepsProps = {
  steps: string[]
  disclaimer: string
  markdown: string
}

const DOWNLOAD_FILENAME = 'phishanatomy_report.md'

export function SafetySteps({ steps, disclaimer, markdown }: SafetyStepsProps) {
  function handleDownload() {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = DOWNLOAD_FILENAME
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="flex w-full flex-col rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs tracking-widest text-zinc-500 uppercase">RECOMMENDED ACTIONS</h3>
        <ShieldCheck aria-hidden="true" className="size-4 text-emerald-400" />
      </div>

      <ol className="mt-4 space-y-3">
        {steps.map((step, index) => (
          <li key={`${index}-${step}`} className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-xs font-bold text-white shadow-md shadow-indigo-500/20"
            >
              {index + 1}
            </span>
            <span className="min-w-0 text-sm leading-relaxed break-words text-zinc-200">
              {step}
            </span>
          </li>
        ))}
      </ol>

      <div aria-hidden="true" className="my-4 h-px bg-white/[0.05]" />

      <button
        type="button"
        onClick={handleDownload}
        className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] text-sm text-zinc-200 transition-colors duration-300 hover:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none"
      >
        <Download aria-hidden="true" className="size-4" />
        Download full report (.md)
      </button>

      <div className="mt-4 rounded-lg border border-white/[0.05] bg-zinc-900/50 p-3">
        <p className="text-xs leading-relaxed text-zinc-500 italic">
          <Info
            aria-hidden="true"
            className="mr-1.5 inline size-3.5 align-[-2px] text-zinc-500"
          />
          {disclaimer}
        </p>
      </div>
    </div>
  )
}

export type { SafetyStepsProps }
