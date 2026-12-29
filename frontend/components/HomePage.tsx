'use client'

import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  ClipboardPaste,
  Copy,
  Flag,
  Mail,
  MoreVertical,
  Puzzle,
  RefreshCw,
  Scan,
  Upload,
  X,
  Zap,
} from 'lucide-react'
import { AppHeader, type NavSection } from '@/components/AppHeader'
import { AnalysisReport, type AnalysisReportData } from '@/components/AnalysisReport'
import type { PhishingAnatomy } from '@/components/AnatomyTable'
import { HeroShield3D } from '@/components/HeroShield3D'
import { TiltCard } from '@/components/TiltCard'
import { UploadDropzone } from '@/components/UploadDropzone'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  analyzeGmailMessage,
  analyzeImage,
  analyzePaste,
  getGmailMessages,
  reportMail,
  type MailItem,
  type Report,
} from '@/lib/api/client'

type Status = 'idle' | 'loading' | 'success' | 'error'
type TabValue = 'upload' | 'gmail'

function normalizeAnatomy(apiReport: Report): PhishingAnatomy {
  const rawAnatomy = apiReport.anatomy ?? {}
  return {
    sender_analysis: String(rawAnatomy.sender_analysis ?? ''),
    urgency_pressure: String(rawAnatomy.urgency_pressure ?? ''),
    credential_harvest: String(rawAnatomy.credential_harvest ?? ''),
    logo_manipulation: rawAnatomy.logo_manipulation ?? { detected: false },
  }
}

function toAnalysisReportData(apiReport: Report, imagePreviewSrc: string, fileName: string): AnalysisReportData {
  return {
    risk_badge: apiReport.risk_badge,
    final_score: apiReport.final_score,
    model_score: apiReport.model_score,
    rule_score: apiReport.rule_score,
    disagreement: apiReport.disagreement,
    contradiction: apiReport.contradiction,
    anatomy: normalizeAnatomy(apiReport),
    red_flags: apiReport.red_flags ?? [],
    safety_steps: apiReport.safety_steps ?? [],
    disclaimer: apiReport.disclaimer,
    markdown: apiReport.markdown,
    ml_phishing_prob: apiReport.ml_phishing_prob,
    ml_spam_prob: apiReport.ml_spam_prob,
    ml_legitimate_prob: apiReport.ml_legitimate_prob,
    ml_top_class: apiReport.ml_top_class,
    binary_spam_score: apiReport.binary_spam_score,
    links: apiReport.links,
    input_type: 'image',
    input_preview: {
      src: imagePreviewSrc,
      alt: apiReport.input_preview || `Uploaded screenshot: ${fileName}`,
    },
  }
}

function toEmailReportData(apiReport: Report, msg: MailItem): AnalysisReportData {
  return {
    risk_badge: apiReport.risk_badge,
    final_score: apiReport.final_score,
    model_score: apiReport.model_score,
    rule_score: apiReport.rule_score,
    disagreement: apiReport.disagreement,
    contradiction: apiReport.contradiction,
    anatomy: normalizeAnatomy(apiReport),
    red_flags: apiReport.red_flags ?? [],
    safety_steps: apiReport.safety_steps ?? [],
    disclaimer: apiReport.disclaimer,
    markdown: apiReport.markdown,
    ml_phishing_prob: apiReport.ml_phishing_prob,
    ml_spam_prob: apiReport.ml_spam_prob,
    ml_legitimate_prob: apiReport.ml_legitimate_prob,
    ml_top_class: apiReport.ml_top_class,
    binary_spam_score: apiReport.binary_spam_score,
    links: apiReport.links,
    input_type: 'email',
    input_preview: {
      from: msg.sender || 'Unknown sender',
      subject: msg.subject || '(No subject)',
      body: apiReport.input_preview || msg.snippet || '',
    },
  }
}

function toPasteReportData(apiReport: Report, rawText: string): AnalysisReportData {
  const fromMatch = rawText.match(/^From:\s*(.+)$/im)
  const subjectMatch = rawText.match(/^Subject:\s*(.+)$/im)
  return {
    risk_badge: apiReport.risk_badge,
    final_score: apiReport.final_score,
    model_score: apiReport.model_score,
    rule_score: apiReport.rule_score,
    disagreement: apiReport.disagreement,
    contradiction: apiReport.contradiction,
    anatomy: normalizeAnatomy(apiReport),
    red_flags: apiReport.red_flags ?? [],
    safety_steps: apiReport.safety_steps ?? [],
    disclaimer: apiReport.disclaimer,
    markdown: apiReport.markdown,
    ml_phishing_prob: apiReport.ml_phishing_prob,
    ml_spam_prob: apiReport.ml_spam_prob,
    ml_legitimate_prob: apiReport.ml_legitimate_prob,
    ml_top_class: apiReport.ml_top_class,
    binary_spam_score: apiReport.binary_spam_score,
    links: apiReport.links,
    input_type: 'email',
    input_preview: {
      from: fromMatch?.[1]?.trim() || 'Pasted email',
      subject: subjectMatch?.[1]?.trim() || '(Pasted email)',
      body: apiReport.input_preview || rawText,
    },
  }
}

function parseSender(raw: string): { name: string; email: string; initial: string } {
  const trimmed = (raw || '').trim()
  const match = trimmed.match(/^(.*?)\s*<([^>]+)>$/)
  if (match) {
    const name = match[1].replace(/^["']|["']$/g, '').trim() || match[2].trim()
    const email = match[2].trim()
    const initial = (name[0] || email[0] || '?').toUpperCase()
    return { name, email, initial }
  }
  const initial = (trimmed[0] || '?').toUpperCase()
  return { name: trimmed || 'Unknown sender', email: trimmed, initial }
}

const AVATAR_GRADIENTS = [
  'from-indigo-500 to-indigo-600',
  'from-violet-500 to-violet-600',
  'from-teal-500 to-teal-600',
  'from-emerald-500 to-emerald-600',
  'from-rose-500 to-rose-600',
  'from-amber-500 to-amber-600',
]

function getAvatarGradient(initial: string): string {
  const code = (initial || '?').charCodeAt(0)
  return AVATAR_GRADIENTS[code % AVATAR_GRADIENTS.length]
}

function formatMailDate(dateStr: string | null, dateEpoch: number | null): string {
  let d: Date | null = null
  if (dateEpoch !== null && dateEpoch !== undefined && Number.isFinite(dateEpoch)) {
    d = new Date(dateEpoch > 1e12 ? dateEpoch : dateEpoch * 1000)
  } else if (dateStr) {
    const parsed = new Date(dateStr)
    if (!Number.isNaN(parsed.getTime())) {
      d = parsed
    }
  }
  if (!d || Number.isNaN(d.getTime())) return ''

  const now = new Date()
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  if (isToday) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  }

  const diffMs = now.getTime() - d.getTime()
  if (diffMs >= 0 && diffMs < 7 * 24 * 60 * 60 * 1000) {
    return d.toLocaleDateString('en-US', { weekday: 'short' })
  }

  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
}

const HERO_PARTICLES = [
  { left: '8%', top: '18%', duration: 6.5, delay: 0.2 },
  { left: '16%', top: '68%', duration: 9.2, delay: 1.1 },
  { left: '24%', top: '30%', duration: 11.4, delay: 0.6 },
  { left: '33%', top: '78%', duration: 8.1, delay: 1.8 },
  { left: '42%', top: '15%', duration: 12.6, delay: 0.4 },
  { left: '51%', top: '54%', duration: 7.4, delay: 2.1 },
  { left: '60%', top: '24%', duration: 10.3, delay: 0.9 },
  { left: '68%', top: '74%', duration: 13.5, delay: 1.4 },
  { left: '76%', top: '38%', duration: 6.8, delay: 0.5 },
  { left: '84%', top: '64%', duration: 11.0, delay: 1.7 },
  { left: '91%', top: '22%', duration: 8.9, delay: 0.8 },
  { left: '47%', top: '84%', duration: 14.0, delay: 1.2 },
]

function GmailIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-8">
      <path d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.908 1.528-1.145C21.69 2.28 24 3.434 24 5.457z" />
    </svg>
  )
}

function LoadingState() {
  const [elapsedSec, setElapsedSec] = useState(0)

  useEffect(() => {
    const interval = setInterval(() => {
      setElapsedSec((prev) => prev + 1)
    }, 1000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="flex flex-col gap-4">
      <div className="mx-auto flex w-full max-w-xl flex-col items-center rounded-2xl border border-white/[0.08] bg-white/[0.03] p-8 text-center backdrop-blur-xl">
        <span className="relative flex size-12 items-center justify-center">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-indigo-500/25" />
          <span className="relative inline-flex size-8 animate-pulse rounded-full bg-gradient-to-br from-indigo-400 to-violet-500 shadow-lg shadow-indigo-500/40" />
        </span>
        <p className="mt-5 text-lg font-medium text-white">Gemma 4 is dissecting...</p>
        <p className="mt-1.5 text-xs text-zinc-400">
          This may take up to 20s on first run... ({elapsedSec}s)
        </p>
        <ul className="mt-6 flex flex-col gap-2.5 text-left text-sm">
          <li className="flex items-center gap-2.5 text-emerald-400">
            <span aria-hidden="true" className="w-4 text-center">
              ✓
            </span>
            Extracting content
          </li>
          <li className="flex items-center gap-2.5 text-zinc-200">
            <span aria-hidden="true" className="flex w-4 items-center justify-center">
              <span className="size-2 animate-pulse rounded-full bg-indigo-400 shadow-[0_0_10px_rgba(99,102,241,0.8)]" />
            </span>
            Analyzing with Gemma 4
          </li>
          <li className="flex items-center gap-2.5 text-zinc-500">
            <span aria-hidden="true" className="w-4 text-center">
              ○
            </span>
            Running rule engine
          </li>
        </ul>
      </div>

      <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2">
        <div className="flex animate-pulse items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6">
          <div className="size-40 rounded-full border-[12px] border-white/[0.06]" />
        </div>
        <div className="flex animate-pulse flex-col gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6">
          <div className="h-3 w-24 rounded-full bg-white/[0.08]" />
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-center gap-3">
                <div className="h-3 w-24 rounded-full bg-white/[0.06]" />
                <div className="h-1.5 flex-1 rounded-full bg-white/[0.06]" />
                <div className="h-3 w-8 rounded-full bg-white/[0.08]" />
              </div>
            ))}
          </div>
          <div className="h-7 w-48 rounded-md bg-white/[0.06]" />
        </div>
      </div>
    </div>
  )
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center rounded-2xl border border-red-500/20 bg-red-500/[0.06] p-8 text-center backdrop-blur-xl">
      <span className="flex size-12 items-center justify-center rounded-full border border-red-500/30 bg-red-500/10 text-red-400">
        <AlertTriangle aria-hidden="true" className="size-5" />
      </span>
      <h2 className="mt-4 text-lg font-medium text-white">Analysis failed</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-zinc-400">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-6 inline-flex h-10 cursor-pointer items-center justify-center rounded-lg bg-gradient-to-r from-indigo-500 to-violet-500 px-5 text-sm font-medium text-white shadow-lg shadow-indigo-500/30 transition-shadow hover:shadow-indigo-500/50 focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none"
      >
        Try again
      </button>
    </div>
  )
}

export function HomePage() {
  const [status, setStatus] = useState<Status>('idle')
  const [report, setReport] = useState<AnalysisReportData | null>(null)
  const [activeTab, setActiveTab] = useState<TabValue>('gmail')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [gmailConnected, setGmailConnected] = useState(false)
  const [gmailMessages, setGmailMessages] = useState<MailItem[]>([])
  const [gmailFilterDays, setGmailFilterDays] = useState<1 | 7 | 30 | null>(null)
  const [gmailMaxResults, setGmailMaxResults] = useState<number>(25)
  const [gmailLoading, setGmailLoading] = useState(false)
  const [gmailError, setGmailError] = useState<string | null>(null)
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null)
  const [selectedEmail, setSelectedEmail] = useState<MailItem | null>(null)
  const [analyzedMail, setAnalyzedMail] = useState<MailItem | null>(null)
  const [showMailboxList, setShowMailboxList] = useState(true)
  const [analyzedCache, setAnalyzedCache] = useState<Record<string, Report>>({})
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [extensionHelpOpen, setExtensionHelpOpen] = useState(false)
  const [pasteModalOpen, setPasteModalOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [showScrollTop, setShowScrollTop] = useState(false)
  const lastFileRef = useRef<File | null>(null)
  const lastPasteRef = useRef<string | null>(null)

  useEffect(() => {
    function handleScroll() {
      setShowScrollTop(window.scrollY > 500)
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    if (!openMenuId) return
    function handleOutsideClick() {
      setOpenMenuId(null)
    }
    window.addEventListener('click', handleOutsideClick)
    return () => window.removeEventListener('click', handleOutsideClick)
  }, [openMenuId])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  async function loadGmailInbox(options?: {
    days?: 1 | 7 | 30 | null
    maxResults?: number
    preserveError?: boolean
  }) {
    const days = options && 'days' in options ? options.days : gmailFilterDays
    const maxResults = options?.maxResults ?? gmailMaxResults

    setGmailLoading(true)
    if (!options?.preserveError) {
      setGmailError(null)
    }
    try {
      const msgs = await getGmailMessages({ days, maxResults })
      setGmailMessages(msgs)
      setGmailConnected(true)
      try {
        window.localStorage.setItem('phishanatomy_gmail_connected', '1')
      } catch {
        // Ignore storage errors
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'not_connected') {
        setGmailConnected(false)
        setGmailMessages([])
        try {
          window.localStorage.removeItem('phishanatomy_gmail_connected')
        } catch {
          // Ignore storage errors
        }
      } else {
        setGmailError(
          err instanceof Error && err.message
            ? err.message
            : 'Failed to load Gmail messages.',
        )
      }
    } finally {
      setGmailLoading(false)
    }
  }

  useEffect(() => {
    try {
      if (window.localStorage.getItem('phishanatomy_gmail_connected') === '1') {
        setGmailConnected(true)
      }
    } catch {
      // Ignore storage errors
    }

    const params = new URLSearchParams(window.location.search)
    const gmailParam = params.get('gmail')
    if (gmailParam === 'connected') {
      setActiveTab('gmail')
      window.history.replaceState({}, '', '/')
    } else if (gmailParam === 'error') {
      setActiveTab('gmail')
      window.history.replaceState({}, '', '/')
      const reason = params.get('reason')
      setGmailError(
        reason
          ? `Gmail authorization failed: ${reason}`
          : 'Gmail authorization failed. Please try connecting again.',
      )
    }
    void loadGmailInbox({ preserveError: gmailParam === 'error' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function analyzeFile(file: File) {
    lastFileRef.current = file
    const objectUrl = URL.createObjectURL(file)
    setPreviewUrl(objectUrl)
    setReport(null)
    setErrorMessage(null)
    setStatus('loading')

    try {
      const apiReport = await analyzeImage(file)
      setReport(toAnalysisReportData(apiReport, objectUrl, file.name))
      setStatus('success')
      window.setTimeout(() => {
        document.getElementById('report')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 100)
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'We could not analyze that screenshot. Make sure the full message is visible and try again.'
      setErrorMessage(message)
      setStatus('error')
    }
  }

  function handleFileSelect(file: File) {
    setActiveTab('upload')
    void analyzeFile(file)
  }

  async function handleTrySample() {
    setActiveTab('upload')
    setReport(null)
    setErrorMessage(null)
    setStatus('loading')

    try {
      const res = await fetch('/demo_assets/phishing_01.png')
      if (!res.ok) {
        throw new Error(`Failed to load sample image (${res.status})`)
      }
      const blob = await res.blob()
      const file = new File([blob], 'phishing_01.png', { type: blob.type || 'image/png' })
      await analyzeFile(file)
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Failed to load sample screenshot.'
      setErrorMessage(message)
      setStatus('error')
    }
  }

  function handleRetry() {
    if (activeTab === 'gmail' && selectedEmail) {
      void handleAnalyzeEmail(selectedEmail)
      return
    }
    if (lastPasteRef.current) {
      void handleAnalyzePaste(lastPasteRef.current)
      return
    }
    if (lastFileRef.current) {
      void analyzeFile(lastFileRef.current)
      return
    }
    setReport(null)
    setErrorMessage(null)
    setStatus('idle')
  }

  async function handleAnalyzePaste(rawText: string) {
    const trimmed = rawText.trim()
    if (!trimmed) return
    lastPasteRef.current = trimmed
    setActiveTab('gmail')
    setSelectedEmailId(null)
    setSelectedEmail(null)
    setAnalyzedMail(null)
    setShowMailboxList(true)
    setPasteModalOpen(false)
    setReport(null)
    setErrorMessage(null)
    setStatus('loading')

    window.setTimeout(() => {
      document.getElementById('report')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 50)

    try {
      const apiReport = await analyzePaste(trimmed)
      setReport(toPasteReportData(apiReport, trimmed))
      setStatus('success')
      window.setTimeout(() => {
        document.getElementById('report')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 100)
    } catch (err) {
      const message =
        err instanceof Error && err.message ? err.message : 'Failed to analyze pasted email.'
      setErrorMessage(message)
      setStatus('error')
    }
  }

  async function handleAnalyzeEmail(msg: MailItem) {
    setSelectedEmailId(msg.id)
    setSelectedEmail(msg)
    setAnalyzedMail(msg)
    setShowMailboxList(false)
    setErrorMessage(null)

    const cached = analyzedCache[msg.id]
    if (cached) {
      setReport(toEmailReportData(cached, msg))
      setStatus('success')
      window.setTimeout(() => {
        document.getElementById('report')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 50)
      return
    }

    setReport(null)
    setStatus('loading')

    try {
      const apiReport = await analyzeGmailMessage(msg.id)
      setAnalyzedCache((prev) => ({ ...prev, [msg.id]: apiReport }))
      setReport(toEmailReportData(apiReport, msg))
      setStatus('success')
      window.setTimeout(() => {
        document.getElementById('report')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 100)
    } catch (err) {
      if (err instanceof Error && err.message === 'not_connected') {
        setGmailConnected(false)
        setGmailMessages([])
        setShowMailboxList(true)
        setAnalyzedMail(null)
        setStatus('idle')
        return
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Failed to analyze this email.'
      setErrorMessage(message)
      setStatus('error')
    }
  }

  function handleBackToInbox() {
    setShowMailboxList(true)
    setAnalyzedMail(null)
    setSelectedEmailId(null)
    setSelectedEmail(null)
    setReport(null)
    setErrorMessage(null)
    setStatus('idle')
  }

  const showHero = !report

  function handleHeaderNavigate(target: NavSection) {
    if (target === 'scanner') {
      setActiveTab('upload')
    } else if (target === 'mailbox') {
      setActiveTab('gmail')
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-zinc-950">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:24px_24px]" />
        <div className="absolute -top-40 -left-40 h-96 w-96 rounded-full bg-indigo-500/20 blur-[120px]" />
        <div className="absolute -top-32 right-0 h-80 w-80 rounded-full bg-violet-500/15 blur-[120px]" />
      </div>

      <AppHeader gmailConnected={gmailConnected} onNavigate={handleHeaderNavigate} />

      <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-6 pb-16">
        {showHero ? (
          <>
            <section
              id="hero"
              className="relative mx-auto max-w-6xl bg-gradient-to-b from-zinc-950 via-zinc-950/90 to-zinc-950 px-6 pt-12 pb-12"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 hidden overflow-hidden md:block"
              >
                {HERO_PARTICLES.map((particle, idx) => (
                  <motion.span
                    key={idx}
                    style={{ left: particle.left, top: particle.top }}
                    animate={{ y: [0, -18, 0], opacity: [0.25, 0.7, 0.25] }}
                    transition={{
                      duration: particle.duration,
                      delay: particle.delay,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                    className="absolute size-1 rounded-full bg-indigo-400/30"
                  />
                ))}
              </div>

              <div className="relative flex flex-col items-center justify-center gap-8 md:flex-row">
                <div className="flex flex-col items-center text-center md:items-start md:text-left">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/20 bg-indigo-500/10 px-3 py-1 text-xs text-indigo-300">
                    <Zap aria-hidden="true" className="size-3.5" />
                    Powered by Gemma 4 · gemma-4-26b-a4b-it
                  </span>
                  <h1 className="mt-5 max-w-2xl text-4xl font-semibold tracking-tight text-balance text-white md:text-6xl">
                    Dissect any{' '}
                    <span className="bg-gradient-to-r from-indigo-400 via-violet-400 to-indigo-300 bg-clip-text text-transparent">
                      phishing
                    </span>{' '}
                    attempt.
                  </h1>
                  <p className="mt-4 max-w-2xl text-lg leading-relaxed text-balance text-zinc-400">
                    Upload a screenshot, connect Gmail, or scan directly from your inbox. Gemma 4
                    reads it. Deterministic rules verify it. Every flag cites its evidence.
                  </p>
                  <div className="mt-7 flex flex-wrap items-center justify-center gap-3 md:justify-start">
                    {!gmailConnected ? (
                      <button
                        type="button"
                        onClick={() => {
                          window.location.href = `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000'}/auth/google`
                        }}
                        className="inline-flex h-11 cursor-pointer items-center justify-center rounded-lg bg-gradient-to-r from-indigo-500 to-violet-500 px-6 text-sm font-medium text-white shadow-lg shadow-indigo-500/30 transition-shadow hover:shadow-indigo-500/50 focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none"
                      >
                        Connect Gmail
                      </button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleTrySample}
                      className="h-11 cursor-pointer rounded-lg border border-white/10 bg-white/[0.03] px-6 text-sm font-medium text-zinc-200 hover:bg-white/[0.06] hover:text-white"
                    >
                      Try sample
                    </Button>
                  </div>
                </div>

                <div className="hidden shrink-0 md:block">
                  <HeroShield3D />
                </div>
              </div>
            </section>

            <div
              aria-hidden="true"
              className="mx-auto my-8 h-px max-w-4xl bg-gradient-to-r from-transparent via-indigo-500/30 to-transparent"
            />

            <div className="mx-auto -mt-2 mb-8 max-w-4xl px-6">
              <div className="flex flex-wrap justify-center gap-3">
                {gmailConnected ? (
                  <button
                    type="button"
                    disabled
                    className="inline-flex h-11 cursor-default items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-5 text-sm font-medium text-emerald-300 opacity-90"
                  >
                    <span aria-hidden="true" className="size-2 rounded-full bg-emerald-400" />
                    Gmail Connected
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      window.location.href = `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000'}/auth/google`
                    }}
                    className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 text-sm font-medium text-white shadow-lg shadow-indigo-500/30 transition-shadow hover:shadow-indigo-500/50"
                  >
                    <Mail aria-hidden="true" className="size-4" />
                    Connect Gmail
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('upload')
                    window.setTimeout(() => {
                      document
                        .getElementById('scanner')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }, 50)
                  }}
                  className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-5 text-sm font-medium text-zinc-200 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <Upload aria-hidden="true" className="size-4" />
                  Upload Screenshot
                </button>

                <button
                  type="button"
                  onClick={() => setPasteModalOpen(true)}
                  className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-5 text-sm font-medium text-zinc-200 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <ClipboardPaste aria-hidden="true" className="size-4" />
                  Paste Email
                </button>
              </div>
            </div>

            <section
              aria-label="Capabilities"
              className="mx-auto mb-12 grid max-w-5xl grid-cols-1 gap-4 md:grid-cols-3"
            >
              <TiltCard
                maxTilt={8}
                perspective="800px"
                className="transition-shadow hover:shadow-lg hover:shadow-indigo-500/20"
              >
                <div className="h-full rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]">
                  <span className="flex size-9 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-300">
                    <Upload aria-hidden="true" className="size-4" />
                  </span>
                  <h2 className="mt-3.5 text-sm font-semibold text-white">Screenshot scanner</h2>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    Drop any image — Gemma 4 vision reads it
                  </p>
                </div>
              </TiltCard>

              <TiltCard
                maxTilt={8}
                perspective="800px"
                className="transition-shadow hover:shadow-lg hover:shadow-indigo-500/20"
              >
                <div className="h-full rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]">
                  <span className="flex size-9 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-300">
                    <Mail aria-hidden="true" className="size-4" />
                  </span>
                  <h2 className="mt-3.5 text-sm font-semibold text-white">Gmail mailbox</h2>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    Read-only OAuth. Analyze any email in one click.
                  </p>
                </div>
              </TiltCard>

              <TiltCard
                maxTilt={8}
                perspective="800px"
                className="transition-shadow hover:shadow-lg hover:shadow-indigo-500/20"
              >
                <div className="h-full rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]">
                  <span className="flex size-9 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-300">
                    <Puzzle aria-hidden="true" className="size-4" />
                  </span>
                  <h2 className="mt-3.5 text-sm font-semibold text-white">Chrome extension</h2>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    Scan the open Gmail message directly from the toolbar.
                  </p>
                </div>
              </TiltCard>
            </section>

            <section
              id="extension"
              aria-label="Chrome Extension"
              className="mx-auto mb-10 max-w-5xl scroll-mt-24"
            >
              <div className="rounded-2xl border border-indigo-500/20 bg-gradient-to-r from-indigo-500/10 via-violet-500/10 to-indigo-500/10 p-6 backdrop-blur-xl">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
                  <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/30">
                    <Puzzle aria-hidden="true" className="size-6" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-semibold text-white">Chrome Extension</h2>
                    <p className="mt-1 text-sm text-zinc-400">
                      Scan any open Gmail message directly from your toolbar. Same backend, same 4
                      signals.
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setExtensionHelpOpen((prev) => !prev)}
                    className="shrink-0 cursor-pointer self-start text-xs text-indigo-200 hover:bg-white/[0.06] hover:text-white sm:self-center"
                  >
                    {extensionHelpOpen ? 'Hide instructions' : 'How to install'}
                  </Button>
                </div>

                {extensionHelpOpen ? (
                  <div className="mt-4 border-t border-white/[0.08] pt-4">
                    <ol className="list-inside list-decimal space-y-1.5 text-xs text-zinc-300">
                      <li>
                        Open <code className="font-mono text-indigo-300">chrome://extensions</code>
                      </li>
                      <li>Enable Developer mode</li>
                      <li>Click &quot;Load unpacked&quot;</li>
                      <li>
                        Select the{' '}
                        <code className="font-mono text-indigo-300">phishanatomy-extension</code>{' '}
                        folder
                      </li>
                      <li>Pin PhishAnatomy to your toolbar</li>
                      <li>
                        Open any Gmail email, click the icon, click &quot;Scan this email&quot;
                      </li>
                    </ol>
                  </div>
                ) : null}
              </div>
            </section>
          </>
        ) : null}

        <div id="scanner" className="scroll-mt-24 pt-2">
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value === 'gmail' ? 'gmail' : 'upload')}
            className="gap-6"
          >
            <TabsList className="mx-auto grid h-11 w-full max-w-md grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-1 text-zinc-400 backdrop-blur-xl group-data-horizontal/tabs:h-11">
              <TabsTrigger
                value="gmail"
                className="h-full rounded-lg border-0 text-sm font-medium text-zinc-400 shadow-none transition-colors hover:text-white data-active:bg-white/[0.08] data-active:text-white dark:data-active:border-transparent dark:data-active:bg-white/[0.08] dark:data-active:text-white"
              >
                <Mail aria-hidden="true" />
                Connect Gmail
              </TabsTrigger>
              <TabsTrigger
                value="upload"
                className="h-full rounded-lg border-0 text-sm font-medium text-zinc-400 shadow-none transition-colors hover:text-white data-active:bg-white/[0.08] data-active:text-white dark:data-active:border-transparent dark:data-active:bg-white/[0.08] dark:data-active:text-white"
              >
                <Upload aria-hidden="true" />
                Upload Screenshot
              </TabsTrigger>
            </TabsList>

            <TabsContent value="upload" className="flex flex-col gap-6">
              <div className="mx-auto w-full max-w-3xl">
                <UploadDropzone onFileSelect={handleFileSelect} isLoading={status === 'loading'} />
              </div>

              {status === 'loading' ? <LoadingState /> : null}

              {status === 'error' ? (
                <ErrorState
                  message={
                    errorMessage ??
                    'We could not analyze that screenshot. Make sure the full message is visible and try again.'
                  }
                  onRetry={handleRetry}
                />
              ) : null}

              {status === 'success' && report && report.input_type === 'image' ? (
                <div id="report" className="scroll-mt-24">
                  <AnalysisReport report={report} />
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="gmail" id="mailbox" className="flex scroll-mt-24 flex-col gap-6">
              {!gmailConnected ? (
                <div className="flex flex-col items-center gap-4">
                  {gmailError ? (
                    <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 rounded-xl border border-red-500/20 bg-red-500/[0.06] px-4 py-3 text-sm text-red-300 backdrop-blur-xl">
                      <div className="flex items-center gap-2.5">
                        <AlertTriangle aria-hidden="true" className="size-4 shrink-0 text-red-400" />
                        <span>{gmailError}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void loadGmailInbox()}
                        className="shrink-0 cursor-pointer text-xs font-medium text-white underline-offset-4 hover:underline"
                      >
                        Retry
                      </button>
                    </div>
                  ) : null}

                  <div className="flex w-full max-w-md flex-col items-center rounded-2xl border border-white/[0.08] bg-white/[0.03] p-8 text-center backdrop-blur-xl">
                    <span className="flex size-16 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/30">
                      <GmailIcon />
                    </span>
                    <div className="mt-5 flex flex-col gap-2">
                      <h2 className="text-xl font-semibold tracking-tight text-white">
                        Connect your Gmail
                      </h2>
                      <p className="text-sm leading-relaxed text-zinc-400">
                        Read-only access. We never send email or modify anything.
                      </p>
                    </div>
                    <div className="mt-6 flex flex-col items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          window.location.href = `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000'}/auth/google`
                        }}
                        className="flex h-11 cursor-pointer items-center justify-center rounded-lg bg-gradient-to-r from-indigo-500 to-violet-500 px-6 text-sm font-medium text-white shadow-lg shadow-indigo-500/30 transition-shadow hover:shadow-indigo-500/50 focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none"
                      >
                        Connect Gmail
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={gmailLoading}
                        onClick={() => void loadGmailInbox()}
                        className="cursor-pointer text-xs text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                      >
                        <RefreshCw
                          aria-hidden="true"
                          className={`mr-1.5 size-3.5 ${gmailLoading ? 'animate-spin' : ''}`}
                        />
                        Refresh connection status
                      </Button>
                      <p className="text-xs text-zinc-500">
                        You will be redirected to Google to authorize
                      </p>
                    </div>
                  </div>
                </div>
              ) : !showMailboxList && analyzedMail ? (
                (() => {
                  const parsed = parseSender(analyzedMail.sender)
                  const formattedDate = formatMailDate(analyzedMail.date, analyzedMail.date_epoch)
                  const avatarGradient = getAvatarGradient(parsed.initial)
                  return (
                    <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-xs font-bold text-white shadow-md ${avatarGradient}`}
                        >
                          {parsed.initial}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-medium tracking-widest text-indigo-300 uppercase">
                              Currently analyzing
                            </span>
                            {formattedDate ? (
                              <span className="font-mono text-[11px] text-zinc-500">
                                · {formattedDate}
                              </span>
                            ) : null}
                          </div>
                          <p className="truncate text-sm font-medium text-white">
                            {parsed.name}{' '}
                            <span className="font-normal text-zinc-400">
                              — {analyzedMail.subject}
                            </span>
                          </p>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleBackToInbox}
                        className="shrink-0 cursor-pointer gap-1 text-xs text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                      >
                        <X aria-hidden="true" className="size-3.5" />
                        Close
                      </Button>
                    </div>
                  )
                })()
              ) : (
                <div className="mx-auto w-full max-w-3xl rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 backdrop-blur-xl">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <h2 className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
                        GMAIL INBOX
                      </h2>
                      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                        <span aria-hidden="true" className="size-2 rounded-full bg-emerald-400" />
                        Connected
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void loadGmailInbox()}
                        disabled={gmailLoading}
                        className="h-8 cursor-pointer gap-1.5 text-xs text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                      >
                        <RefreshCw
                          aria-hidden="true"
                          className={`size-3.5 ${gmailLoading ? 'animate-spin' : ''}`}
                        />
                        Refresh
                      </Button>
                      <button
                        type="button"
                        disabled={gmailLoading}
                        onClick={() => {
                          const nextMax = gmailMaxResults * 2
                          setGmailMaxResults(nextMax)
                          void loadGmailInbox({ maxResults: nextMax })
                        }}
                        className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-indigo-500/30 bg-gradient-to-r from-indigo-500/15 to-violet-500/15 px-3 text-xs font-medium text-indigo-200 transition-colors hover:from-indigo-500/25 hover:to-violet-500/25 disabled:opacity-50"
                      >
                        Fetch more
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {(
                      [
                        { label: '24 hours', days: 1 },
                        { label: '7 days', days: 7 },
                        { label: '30 days', days: 30 },
                        { label: 'All time', days: null },
                      ] as const
                    ).map((chip) => {
                      const isActive = gmailFilterDays === chip.days
                      return (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => {
                            setGmailFilterDays(chip.days)
                            void loadGmailInbox({ days: chip.days })
                          }}
                          className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors ${
                            isActive
                              ? 'border-indigo-500/40 bg-indigo-500/20 text-indigo-200'
                              : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:bg-white/[0.06]'
                          }`}
                        >
                          {chip.label}
                        </button>
                      )
                    })}
                  </div>

                  <div className="mt-3 space-y-1.5">
                    {gmailLoading ? (
                      <>
                        {[0, 1, 2, 3, 4].map((row) => (
                          <div
                            key={row}
                            className="h-14 animate-pulse rounded-xl bg-white/[0.03]"
                          />
                        ))}
                      </>
                    ) : gmailError ? (
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-red-500/20 bg-red-500/[0.06] px-4 py-3 text-sm text-red-300">
                        <div className="flex items-center gap-2.5">
                          <AlertTriangle
                            aria-hidden="true"
                            className="size-4 shrink-0 text-red-400"
                          />
                          <span>{gmailError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void loadGmailInbox()}
                          className="shrink-0 cursor-pointer text-xs font-medium text-white underline-offset-4 hover:underline"
                        >
                          Retry
                        </button>
                      </div>
                    ) : gmailMessages.length === 0 ? (
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-6 text-center text-xs text-zinc-500">
                        No messages in this date range
                      </div>
                    ) : !showMailboxList && analyzedMail ? (
                (() => {
                  const parsed = parseSender(analyzedMail.sender)
                  const formattedDate = formatMailDate(analyzedMail.date, analyzedMail.date_epoch)
                  const avatarGradient = getAvatarGradient(parsed.initial)
                  return (
                    <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-xs font-bold text-white shadow-md ${avatarGradient}`}
                        >
                          {parsed.initial}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-medium tracking-widest text-indigo-300 uppercase">
                              Currently analyzing
                            </span>
                            {formattedDate ? (
                              <span className="font-mono text-[11px] text-zinc-500">
                                · {formattedDate}
                              </span>
                            ) : null}
                          </div>
                          <p className="truncate text-sm font-medium text-white">
                            {parsed.name}{' '}
                            <span className="font-normal text-zinc-400">
                              — {analyzedMail.subject}
                            </span>
                          </p>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleBackToInbox}
                        className="shrink-0 cursor-pointer gap-1 text-xs text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                      >
                        <X aria-hidden="true" className="size-3.5" />
                        Close
                      </Button>
                    </div>
                  )
                })()
              ) : (
                      gmailMessages.map((msg) => {
                        const parsed = parseSender(msg.sender)
                        const isSelected = selectedEmailId === msg.id
                        const isCached = Boolean(analyzedCache[msg.id])
                        const isMenuOpen = openMenuId === msg.id
                        const formattedDate = formatMailDate(msg.date, msg.date_epoch)
                        const avatarGradient = getAvatarGradient(parsed.initial)

                        return (
                          <div
                            key={msg.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              if (status !== 'loading') void handleAnalyzeEmail(msg)
                            }}
                            onKeyDown={(e) => {
                              if ((e.key === 'Enter' || e.key === ' ') && status !== 'loading') {
                                e.preventDefault()
                                void handleAnalyzeEmail(msg)
                              }
                            }}
                            className={`relative flex cursor-pointer items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 transition hover:bg-white/[0.06] ${
                              isSelected ? 'border-indigo-500/30 bg-white/[0.06]' : ''
                            } ${isMenuOpen ? 'z-30' : ''}`}
                          >
                            <span
                              aria-hidden="true"
                              className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-xs font-bold text-white shadow-md ${avatarGradient}`}
                            >
                              {parsed.initial}
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <p className="truncate text-sm font-medium text-white">
                                  {parsed.name}
                                </p>
                                <span className="truncate text-xs text-zinc-300">
                                  · {msg.subject}
                                </span>
                                {isCached ? (
                                  <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                                    ✓ analyzed
                                  </span>
                                ) : null}
                              </div>
                              <p className="line-clamp-1 text-xs break-words text-zinc-500">
                                {msg.snippet}
                              </p>
                            </div>

                            <div className="flex flex-shrink-0 items-center gap-2 text-right">
                              {formattedDate ? (
                                <span className="font-mono text-[11px] text-zinc-500">
                                  {formattedDate}
                                </span>
                              ) : null}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  void handleAnalyzeEmail(msg)
                                }}
                                disabled={status === 'loading'}
                                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-gradient-to-r from-indigo-500 to-violet-500 px-3 text-xs font-medium text-white shadow-md shadow-indigo-500/25 transition-shadow hover:shadow-indigo-500/45 disabled:opacity-50"
                              >
                                <Scan aria-hidden="true" className="size-3" />
                                Analyze
                              </button>

                              <div className="relative">
                                <button
                                  type="button"
                                  aria-label="More actions"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setOpenMenuId((curr) => (curr === msg.id ? null : msg.id))
                                  }}
                                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-white"
                                >
                                  <MoreVertical aria-hidden="true" className="size-4" />
                                </button>

                                {isMenuOpen ? (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute top-full right-0 z-30 mt-1 min-w-[160px] rounded-xl border border-white/10 bg-zinc-900/95 py-1 text-left shadow-2xl backdrop-blur-xl"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null)
                                        void handleAnalyzeEmail(msg)
                                      }}
                                      className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-xs text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                                    >
                                      <Scan aria-hidden="true" className="size-3.5" />
                                      Analyze
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null)
                                        void reportMail(
                                          analyzedCache[msg.id] ?? null,
                                          msg.subject || '',
                                          msg.sender || '',
                                          msg.snippet || '',
                                        ).catch(() => {})
                                      }}
                                      className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-xs text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                                    >
                                      <Flag aria-hidden="true" className="size-3.5" />
                                      Report
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null)
                                        void navigator.clipboard
                                          ?.writeText(msg.sender || '')
                                          .catch(() => {})
                                      }}
                                      className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-xs text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                                    >
                                      <Copy aria-hidden="true" className="size-3.5" />
                                      Copy sender
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              )}

              {status === 'loading' ? <LoadingState /> : null}

              {status === 'error' ? (
                <ErrorState
                  message={errorMessage ?? 'Failed to analyze this email.'}
                  onRetry={handleRetry}
                />
              ) : null}

              {status === 'success' && report && report.input_type === 'email' ? (
                <div id="report" className="flex scroll-mt-24 flex-col gap-4">
                  <div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleBackToInbox}
                      className="cursor-pointer gap-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                    >
                      <ArrowLeft aria-hidden="true" className="size-4" />
                      Analyze another email
                    </Button>
                  </div>
                  <AnalysisReport report={report} />
                </div>
              ) : null}
            </TabsContent>
          </Tabs>
        </div>
      </main>

      {pasteModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="paste-email-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-white/[0.08] bg-zinc-950/95 p-6 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center justify-between gap-3">
              <h2 id="paste-email-title" className="text-base font-semibold text-white">
                Paste Email
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setPasteModalOpen(false)}
                className="cursor-pointer rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>

            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Paste the full email text here (Subject:, From:, body...)"
              className="mt-4 max-h-[400px] min-h-[200px] w-full rounded-xl border border-white/10 bg-zinc-900/60 p-4 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/50 focus:outline-none"
            />

            <div className="mt-4 flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setPasteModalOpen(false)}
                className="cursor-pointer text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              >
                Cancel
              </Button>
              <button
                type="button"
                disabled={!pasteText.trim() || status === 'loading'}
                onClick={() => void handleAnalyzePaste(pasteText)}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-lg bg-gradient-to-r from-indigo-500 to-violet-500 px-5 text-sm font-medium text-white shadow-lg shadow-indigo-500/30 transition-shadow hover:shadow-indigo-500/50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Analyze
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <footer className="relative z-10 flex flex-col items-center gap-1 py-8 text-center text-xs text-zinc-600">
        <p>PhishAnatomy · Built with Gemma 4 · MLH Hacktoberfest 2026</p>
        <a href="/popup.html" className="transition-colors hover:text-zinc-400">
          Extension popup →
        </a>
      </footer>

      {showScrollTop ? (
        <button
          type="button"
          aria-label="Scroll to top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed right-6 bottom-6 z-40 flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-indigo-500/40 bg-indigo-500/20 text-indigo-200 shadow-lg shadow-indigo-500/20 backdrop-blur-xl transition-all duration-200 hover:bg-indigo-500/30 hover:shadow-indigo-500/40"
        >
          <ArrowUp aria-hidden="true" className="size-5" />
        </button>
      ) : null}
    </div>
  )
}
