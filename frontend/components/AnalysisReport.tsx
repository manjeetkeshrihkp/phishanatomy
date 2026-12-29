'use client'

import { useState } from 'react'
import { motion, type Variants } from 'framer-motion'
import { AlertTriangle, Check, Flag, ShieldCheck } from 'lucide-react'
import { AnatomyTable, type PhishingAnatomy } from '@/components/AnatomyTable'
import { RedFlagCard, type RedFlagCardProps } from '@/components/RedFlagCard'
import { RiskBadge, type RiskLevel } from '@/components/RiskBadge'
import { SafetySteps } from '@/components/SafetySteps'
import { ScoreBreakdown } from '@/components/ScoreBreakdown'
import { ScoreRing } from '@/components/ScoreRing'
import { TiltCard } from '@/components/TiltCard'
import { Button } from '@/components/ui/button'
import { inspectSandbox, reportMail, type SandboxResponse } from '@/lib/api/client'
import { defaultTransition } from '@/lib/motion'

export type AnalysisReportInput =
  | {
      input_type: 'image'
      input_preview: { src: string; alt?: string }
    }
  | {
      input_type: 'email'
      input_preview: { from: string; subject: string; body: string }
    }

type AnalysisReportBase = {
  risk_badge: RiskLevel
  final_score: number
  model_score: number
  rule_score: number
  disagreement: boolean
  contradiction: boolean | string | null
  anatomy: PhishingAnatomy
  red_flags: RedFlagCardProps[]
  safety_steps: string[]
  disclaimer: string
  markdown: string
  ml_phishing_prob?: number | null
  ml_spam_prob?: number | null
  ml_legitimate_prob?: number | null
  ml_top_class?: string | null
  binary_spam_score?: number | null
  links?: { display_text: string; href: string }[] | null
}

export type AnalysisReportData = AnalysisReportBase & AnalysisReportInput

export type AnalysisReportProps = {
  report: AnalysisReportData
}

const cardVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: (index: number) => ({
    opacity: 1,
    y: 0,
    transition: { ...defaultTransition, delay: index * 0.05 },
  }),
}

export function AnalysisReport({ report }: AnalysisReportProps) {
  const [sandboxLoadingFor, setSandboxLoadingFor] = useState<string | null>(null)
  const [sandboxResults, setSandboxResults] = useState<Record<string, SandboxResponse>>({})
  const [sandboxErrors, setSandboxErrors] = useState<Record<string, string>>({})
  const [demoLoading, setDemoLoading] = useState(false)
  const [demoResult, setDemoResult] = useState<SandboxResponse | null>(null)
  const [demoError, setDemoError] = useState<string | null>(null)
  const [reportSubmitting, setReportSubmitting] = useState(false)
  const [reported, setReported] = useState(false)
  const [reportError, setReportError] = useState<string | null>(null)

  const flagCount = report.red_flags.length
  const verifiedCount = report.red_flags.filter((flag) => flag.validated === true).length
  const unverifiedCount = report.red_flags.filter((flag) => flag.validated === null).length
  const fabricatedCount = report.red_flags.filter((flag) => flag.validated === false).length

  const summaryParts = [`${flagCount} red flag${flagCount === 1 ? '' : 's'}`]
  if (verifiedCount > 0) summaryParts.push(`${verifiedCount} verified`)
  if (unverifiedCount > 0) summaryParts.push(`${unverifiedCount} unverified`)
  if (fabricatedCount > 0) summaryParts.push(`${fabricatedCount} fabricated`)

  const hasWarning = Boolean(report.contradiction) || report.disagreement
  const flagsStartIndex = 5

  const candidateLinks = (() => {
    const seen = new Set<string>()
    const result: { display_text: string; href: string }[] = []

    if (report.links && report.links.length > 0) {
      for (const link of report.links) {
        if (link.href && !seen.has(link.href)) {
          seen.add(link.href)
          result.push({ display_text: link.display_text || link.href, href: link.href })
        }
      }
      return result
    }

    const urlRegex = /https?:\/\/[^\s"'<>]+/g
    for (const flag of report.red_flags) {
      const quote = flag.quote ?? ''
      const matches = quote.match(urlRegex) ?? []
      for (const href of matches) {
        if (!seen.has(href)) {
          seen.add(href)
          result.push({ display_text: href, href })
        }
      }
    }
    return result
  })()

  async function handleInspectLink(href: string) {
    setSandboxLoadingFor(href)
    setSandboxErrors((prev) => {
      const next = { ...prev }
      delete next[href]
      return next
    })
    try {
      const res = await inspectSandbox(href)
      setSandboxResults((prev) => ({ ...prev, [href]: res }))
    } catch (err) {
      const message =
        err instanceof Error && err.message ? err.message : 'Unknown error'
      setSandboxErrors((prev) => ({
        ...prev,
        [href]: `Sandbox inspection failed: ${message}`,
      }))
    } finally {
      setSandboxLoadingFor((current) => (current === href ? null : current))
    }
  }

  async function handleInspectDemoLink() {
    setDemoLoading(true)
    setDemoError(null)
    try {
      const res = await inspectSandbox(
        `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000'}/demo/redirect`,
      )
      setDemoResult(res)
    } catch (err) {
      const message =
        err instanceof Error && err.message ? err.message : 'Unknown error'
      setDemoError(`Sandbox inspection failed: ${message}`)
    } finally {
      setDemoLoading(false)
    }
  }

  async function handleReportEmail() {
    if (reportSubmitting || reported) return
    setReportSubmitting(true)
    setReportError(null)
    const subject = report.input_type === 'email' ? report.input_preview.subject : ''
    const sender = report.input_type === 'email' ? report.input_preview.from : ''
    const body = report.input_type === 'email' ? report.input_preview.body : ''

    try {
      await reportMail(report, subject, sender, body)
      setReported(true)
    } catch (err) {
      const message =
        err instanceof Error && err.message ? err.message : 'Failed to report email.'
      setReportError(message)
    } finally {
      setReportSubmitting(false)
    }
  }

  function renderSandboxResult(result: SandboxResponse) {
    const isUnreachable = result.reachable === false || result.dns_failed === true
    const verdictRisk = result.sandbox_verdict?.risk?.toLowerCase() ?? 'medium'
    const verdictBadgeClass =
      verdictRisk === 'high'
        ? 'border-red-500/30 bg-red-500/15 text-red-300'
        : verdictRisk === 'low'
          ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
          : 'border-amber-500/30 bg-amber-500/15 text-amber-300'

    if (isUnreachable) {
      return (
        <div className="flex flex-col gap-3 border-t border-white/[0.06] pt-3">
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs font-medium text-red-300">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-red-400" />
            <span>HOST UNREACHABLE — DNS resolution failed</span>
          </div>

          {result.error ? (
            <p className="rounded-lg bg-zinc-950/50 p-2.5 font-mono text-xs break-all text-red-300/90">
              {result.error}
            </p>
          ) : null}

          {result.rule_flags && result.rule_flags.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {result.rule_flags.map((flag, idx) => {
                const label =
                  typeof flag === 'string'
                    ? flag
                    : flag.type ?? flag.label ?? flag.name ?? 'rule_flag'
                return (
                  <span
                    key={`${label}-${idx}`}
                    className="shrink-0 rounded-full border border-violet-500/20 bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium tracking-wider text-violet-300 uppercase"
                  >
                    {label}
                  </span>
                )
              })}
            </div>
          ) : null}

          {result.sandbox_verdict ? (
            <div className="flex flex-col gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase ${verdictBadgeClass}`}
                >
                  {verdictRisk}
                </span>
                {result.sandbox_verdict.claimed_brand ? (
                  <span className="text-xs font-medium text-zinc-200">
                    Claimed brand: {result.sandbox_verdict.claimed_brand}
                  </span>
                ) : null}
              </div>
              <p className="text-xs leading-relaxed text-zinc-300">
                {result.sandbox_verdict.summary}
              </p>
            </div>
          ) : null}

          <p className="text-[10px] text-zinc-500 italic">
            No network request was made. Rule-based analysis of the URL string was still performed.
          </p>
        </div>
      )
    }

    const snippetText = result.text_snippet ?? ''
    const truncatedSnippet =
      snippetText.length > 200 ? `${snippetText.slice(0, 200)}…` : snippetText

    return (
      <div className="flex flex-col gap-3 border-t border-white/[0.06] pt-3">
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 p-2.5 text-xs text-amber-300">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-amber-400" />
          <span>
            Rendered in isolated inert sandbox · scripts, forms, and external trackers stripped ·
            nothing executed on your device.
          </span>
        </div>

        {result.redirect_chain && result.redirect_chain.length > 0 ? (
          <div className="flex flex-col gap-1">
            <span className="text-[10px] tracking-widest text-zinc-500 uppercase">
              Redirect chain
            </span>
            <div className="flex flex-col gap-1 rounded-lg bg-zinc-950/50 p-2.5">
              {result.redirect_chain.map((step, idx) => (
                <div key={idx} className="font-mono text-xs break-all text-zinc-300">
                  {step.status} · {step.from} → {step.to}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-1">
          {result.title ? (
            <p className="text-xs font-medium text-zinc-200">{result.title}</p>
          ) : null}
          {truncatedSnippet ? (
            <p className="text-xs leading-relaxed text-zinc-400">{truncatedSnippet}</p>
          ) : null}
        </div>

        {result.has_password_form || result.external_trackers_count > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {result.has_password_form ? (
              <span className="inline-flex items-center rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-red-300 uppercase">
                PASSWORD FORM DETECTED
              </span>
            ) : null}
            {result.external_trackers_count > 0 ? (
              <span className="text-xs text-amber-300">
                {result.external_trackers_count} external tracker(s) stripped
              </span>
            ) : null}
          </div>
        ) : null}

        {result.sandbox_verdict ? (
          <div className="flex flex-col gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase ${verdictBadgeClass}`}
              >
                {verdictRisk}
              </span>
              {result.sandbox_verdict.claimed_brand ? (
                <span className="text-xs font-medium text-zinc-200">
                  Claimed brand: {result.sandbox_verdict.claimed_brand}
                </span>
              ) : null}
            </div>
            <p className="text-xs leading-relaxed text-zinc-300">
              {result.sandbox_verdict.summary}
            </p>
          </div>
        ) : null}

        <iframe
          sandbox=""
          srcDoc={result.sanitized_html}
          title="Safe sandbox preview"
          className="h-64 w-full max-w-full rounded-lg border border-white/10 bg-white"
        />

        {result.safety_note ? (
          <p className="text-[10px] text-zinc-500 italic">{result.safety_note}</p>
        ) : null}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.2fr]">
      <motion.div
        variants={cardVariants}
        custom={0}
        initial="hidden"
        animate="visible"
        className="flex min-w-0 flex-col gap-4 self-start"
      >
        <div className="min-w-0 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 break-words backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]">
          <h3 className="mb-3 text-xs tracking-widest text-zinc-500 uppercase">ML VERDICT</h3>
          <div className="flex flex-col gap-2.5">
            {[
              {
                key: 'phishing',
                label: 'Phishing',
                prob: report.ml_phishing_prob,
                cardClass: 'border-red-500/20 bg-red-500/[0.08] text-red-300',
                ringClass: 'ring-2 ring-red-500/50 ring-offset-2 ring-offset-zinc-950',
              },
              {
                key: 'spam',
                label: 'Spam',
                prob: report.ml_spam_prob,
                cardClass: 'border-amber-500/20 bg-amber-500/[0.08] text-amber-300',
                ringClass: 'ring-2 ring-amber-500/50 ring-offset-2 ring-offset-zinc-950',
              },
              {
                key: 'legitimate',
                label: 'Legitimate',
                prob: report.ml_legitimate_prob,
                cardClass: 'border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-300',
                ringClass: 'ring-2 ring-emerald-500/50 ring-offset-2 ring-offset-zinc-950',
              },
            ].map((item) => {
              const hasProb =
                item.prob !== null && item.prob !== undefined && Number.isFinite(item.prob)
              const isTop = report.ml_top_class === item.key

              return (
                <div
                  key={item.key}
                  className={`rounded-xl border p-3 ${item.cardClass} ${isTop ? item.ringClass : ''}`}
                >
                  <div
                    className={`font-mono text-2xl font-bold ${!hasProb ? 'text-zinc-500' : ''}`}
                  >
                    {hasProb ? `${Math.round((item.prob as number) * 100)}%` : '—'}
                  </div>
                  <div className="text-[10px] tracking-widest uppercase opacity-80">
                    {item.label}
                  </div>
                </div>
              )
            })}
          </div>
          <p className="mt-3 text-[10px] text-zinc-500 italic">
            3-class ML · trained on 82k Kaggle emails
          </p>
        </div>

        <div className="h-fit max-w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]">
          <h3 className="mb-3 text-xs tracking-widest text-zinc-500 uppercase">INPUT</h3>

          {report.input_type === 'image' ? (
            <img
              src={report.input_preview.src}
              alt={report.input_preview.alt ?? 'Uploaded input screenshot'}
              className="w-full rounded-xl border border-white/10 object-contain shadow-lg"
            />
          ) : (
            <>
              <div className="mb-2 rounded-lg bg-zinc-900/50 p-3">
                <p className="text-xs break-words text-zinc-400">
                  From: {report.input_preview.from}
                </p>
                <p className="mt-1 text-xs break-words text-zinc-400">
                  Subject: {report.input_preview.subject}
                </p>
              </div>
              <div className="max-h-[400px] overflow-y-auto rounded-lg border border-white/[0.05] bg-zinc-900/50 p-4 font-mono text-xs break-words break-all whitespace-pre-wrap text-zinc-300">
                {report.input_preview.body}
              </div>
            </>
          )}
        </div>
      </motion.div>

      <div className="min-w-0 space-y-4">
        <motion.div
          variants={cardVariants}
          custom={1}
          initial="hidden"
          animate="visible"
          className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-500/40 to-transparent"
          />
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
            <ScoreRing score={report.final_score} level={report.risk_badge} size={180} />

            <div className="flex min-w-0 flex-1 flex-col items-center text-center sm:items-start sm:text-left">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <RiskBadge level={report.risk_badge} score={report.final_score} size="lg" />
                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/20 bg-indigo-500/10 px-2 py-1 text-[10px] tracking-widest text-indigo-300 uppercase">
                  Powered by Gemma 4 · gemma-4-26b-a4b-it
                </span>
                <button
                  type="button"
                  disabled={reportSubmitting || reported}
                  onClick={() => void handleReportEmail()}
                  className={
                    reported
                      ? 'inline-flex cursor-default items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300'
                      : 'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-400 transition-colors hover:border-red-500/30 hover:text-red-300 disabled:opacity-50'
                  }
                >
                  {reported ? (
                    <>
                      <Check aria-hidden="true" className="size-3.5" />
                      Reported
                    </>
                  ) : (
                    <>
                      <Flag aria-hidden="true" className="size-3.5" />
                      {reportSubmitting ? 'Reporting...' : 'Report this email'}
                    </>
                  )}
                </button>
              </div>
              {reported ? (
                <p className="mt-2 text-xs text-emerald-400">
                  Report submitted — thank you for helping improve detection.
                </p>
              ) : null}
              {reportError ? (
                <p className="mt-2 text-xs text-red-400">{reportError}</p>
              ) : null}
              <p className="mt-3 text-sm text-zinc-400">{summaryParts.join(' · ')}</p>

              {hasWarning ? (
                <div className="mt-3 flex w-full items-start gap-2.5 rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-300">
                  <AlertTriangle
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-amber-400"
                  />
                  <div className="flex flex-col gap-1.5 text-left">
                    {report.contradiction ? (
                      <p>
                        {typeof report.contradiction === 'string'
                          ? report.contradiction
                          : 'Contradiction detected — the model narrative conflicts with the rule engine. Review the flags below.'}
                      </p>
                    ) : null}
                    {report.disagreement ? (
                      <p>Model and rules disagree by &gt;0.4 — see flags for evidence</p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </motion.div>

        <motion.div
          variants={cardVariants}
          custom={2}
          initial="hidden"
          animate="visible"
        >
          <TiltCard>
            <ScoreBreakdown
              modelScore={report.model_score}
              ruleScore={report.rule_score}
              finalScore={report.final_score}
              disagreement={report.disagreement}
              mlPhishingProb={report.ml_phishing_prob}
              mlSpamProb={report.ml_spam_prob}
              mlLegitimateProb={report.ml_legitimate_prob}
              mlTopClass={report.ml_top_class}
              binarySpamScore={report.binary_spam_score}
            />
          </TiltCard>
        </motion.div>

        <motion.div
          variants={cardVariants}
          custom={3}
          initial="hidden"
          animate="visible"
        >
          <TiltCard>
            <AnatomyTable anatomy={report.anatomy} />
          </TiltCard>
        </motion.div>

        <TiltCard>
          <div>
            <motion.h3
              variants={cardVariants}
              custom={4}
              initial="hidden"
              animate="visible"
              className="mb-2 flex items-center gap-2 text-xs tracking-widest text-zinc-500 uppercase"
            >
              <AlertTriangle aria-hidden="true" className="size-4 text-red-400" />
              RED FLAGS
            </motion.h3>

            <div className="space-y-3">
              {report.red_flags.map((flag, index) => (
                <motion.div
                  key={`${flag.type}-${index}`}
                  variants={cardVariants}
                  custom={flagsStartIndex + index}
                  initial="hidden"
                  animate="visible"
                >
                  <RedFlagCard {...flag} />
                </motion.div>
              ))}
            </div>
          </div>
        </TiltCard>

        <TiltCard>
          <motion.div
            variants={cardVariants}
            custom={flagsStartIndex + flagCount}
            initial="hidden"
            animate="visible"
            className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]"
          >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-xs tracking-widest text-zinc-500 uppercase">
              <ShieldCheck aria-hidden="true" className="size-4 text-indigo-400" />
              SAFE LINK SANDBOX · ZERO-TOUCH
            </h3>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-zinc-400">
                {candidateLinks.length} link(s) detected
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={demoLoading}
                onClick={() => void handleInspectDemoLink()}
                className="h-7 cursor-pointer px-2.5 text-xs text-indigo-300 hover:bg-white/[0.06] hover:text-indigo-200"
              >
                Try demo link
              </Button>
            </div>
          </div>

          {demoLoading ? (
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span className="inline-flex size-2 animate-pulse rounded-full bg-indigo-400" />
              <span>Tracing redirects in sandbox...</span>
            </div>
          ) : null}

          {demoError ? <p className="text-xs text-red-400">{demoError}</p> : null}

          {demoResult ? (
            <div className="flex flex-col gap-3 rounded-xl border border-indigo-500/20 bg-zinc-900/40 p-3.5">
              <span className="font-mono text-xs text-indigo-300">
                Demo: {process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000'}/demo/redirect
              </span>
              {renderSandboxResult(demoResult)}
            </div>
          ) : null}

          {candidateLinks.length === 0 ? (
            <p className="text-xs text-zinc-500">No external links detected</p>
          ) : (
            <div className="flex flex-col gap-3">
              {candidateLinks.map((link) => {
                const isLoading = sandboxLoadingFor === link.href
                const result = sandboxResults[link.href]
                const error = sandboxErrors[link.href]

                return (
                  <div
                    key={link.href}
                    className="flex flex-col gap-3 rounded-xl border border-white/[0.06] bg-zinc-900/40 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-300">
                        {link.href}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isLoading}
                        onClick={() => void handleInspectLink(link.href)}
                        className="shrink-0 cursor-pointer border-white/15 bg-white/[0.03] text-xs text-zinc-200 hover:bg-white/[0.08] hover:text-white"
                      >
                        Inspect in Sandbox
                      </Button>
                    </div>

                    {isLoading ? (
                      <div className="flex items-center gap-2 text-xs text-zinc-400">
                        <span className="inline-flex size-2 animate-pulse rounded-full bg-indigo-400" />
                        <span>Tracing redirects in sandbox...</span>
                      </div>
                    ) : null}

                    {error ? <p className="text-xs text-red-400">{error}</p> : null}

                    {result ? renderSandboxResult(result) : null}
                  </div>
                )
              })}
            </div>
          )}
          </motion.div>
        </TiltCard>

        <motion.div
          variants={cardVariants}
          custom={flagsStartIndex + flagCount + 1}
          initial="hidden"
          animate="visible"
        >
          <SafetySteps
            steps={report.safety_steps}
            disclaimer={report.disclaimer}
            markdown={report.markdown}
          />
        </motion.div>
      </div>
    </div>
  )
}
