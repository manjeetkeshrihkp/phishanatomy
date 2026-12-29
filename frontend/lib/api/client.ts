import type { PhishingAnatomy } from '@/components/AnatomyTable'
import type { RedFlagCardProps } from '@/components/RedFlagCard'
import type { RiskLevel } from '@/components/RiskBadge'

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export type Report = {
  id: string
  input_type: 'image' | 'email' | 'sms' | 'url'
  risk_badge: RiskLevel
  final_score: number
  model_score: number
  rule_score: number
  disagreement: boolean
  contradiction: boolean
  anatomy: Partial<PhishingAnatomy> & Record<string, unknown>
  red_flags: RedFlagCardProps[]
  safety_steps: string[]
  disclaimer: string
  markdown: string
  input_preview: string
  cached?: boolean
  ml_phishing_prob?: number | null
  ml_spam_prob?: number | null
  ml_legitimate_prob?: number | null
  ml_top_class?: string | null
  binary_spam_score?: number | null
  links?: { display_text: string; href: string }[] | null
}

export type AnalyzeTextPayload = {
  subject?: string | null
  sender_display?: string | null
  sender_address?: string | null
  reply_to?: string | null
  body: string
}

export type MailItem = {
  id: string
  subject: string
  sender: string
  snippet: string
  date: string | null
  date_epoch: number | null
}

export type GmailMessage = MailItem

export type HealthResponse = {
  status: string
  gemma_ready: boolean
  oauth_ready: boolean
}

export type SandboxRedirectStep = {
  status: number
  from: string
  to: string
}

export type SandboxVerdict = {
  risk: 'high' | 'medium' | 'low' | string
  claimed_brand?: string | null
  summary: string
}

export type SandboxResponse = {
  reachable?: boolean
  dns_failed?: boolean
  error?: string | null
  input_url: string
  final_url: string
  redirect_chain: SandboxRedirectStep[]
  title: string | null
  text_snippet: string | null
  has_password_form: boolean
  external_trackers_count: number
  sanitized_html: string
  rule_flags: Array<string | { type?: string; label?: string; name?: string }>
  ml_top_class: string | null
  ml_phishing_prob: number | null
  sandbox_verdict: SandboxVerdict
  safety_note: string
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `Request failed with status ${res.status}`)
  }
  return (await res.json()) as T
}

export async function analyzeImage(file: File): Promise<Report> {
  const formData = new FormData()
  formData.append('file', file)

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 30_000)
  const t0 = performance.now()

  try {
    const res = await fetch(`${API_BASE}/analyze/image`, {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    })
    return await handleResponse<Report>(res)
  } catch (err) {
    if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new Error('Analysis timed out — retry or use cached sample.')
    }
    throw err
  } finally {
    clearTimeout(timeoutId)
    console.log('analyzeImage ms:', performance.now() - t0)
  }
}

export async function analyzeText(payload: AnalyzeTextPayload): Promise<Report> {
  const res = await fetch(`${API_BASE}/analyze/text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return handleResponse<Report>(res)
}

export async function analyzePaste(text: string): Promise<Report> {
  const res = await fetch(`${API_BASE}/analyze/paste`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  })
  return handleResponse<Report>(res)
}

export async function reportMail(
  report: unknown,
  subject: string,
  sender: string,
  body: string,
): Promise<unknown> {
  const res = await fetch(`${API_BASE}/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ report, subject, sender, body }),
  })
  return handleResponse<unknown>(res)
}

export async function health(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/health`, {
    method: 'GET',
  })
  return handleResponse<HealthResponse>(res)
}

export async function getGmailMessages(options?: {
  days?: number | null
  maxResults?: number
}): Promise<MailItem[]> {
  const params = new URLSearchParams()
  params.set('max_results', String(options?.maxResults ?? 25))
  if (options?.days !== null && options?.days !== undefined) {
    params.set('days', String(options.days))
  }
  const res = await fetch(`${API_BASE}/gmail/messages?${params.toString()}`, {
    method: 'GET',
  })
  if (res.status === 401) {
    throw new Error('not_connected')
  }
  return handleResponse<MailItem[]>(res)
}

export async function analyzeGmailMessage(id: string): Promise<Report> {
  const res = await fetch(`${API_BASE}/gmail/analyze/${encodeURIComponent(id)}`, {
    method: 'POST',
  })
  if (res.status === 401) {
    throw new Error('not_connected')
  }
  return handleResponse<Report>(res)
}

export async function inspectSandbox(url: string): Promise<SandboxResponse> {
  const res = await fetch(`${API_BASE}/sandbox/inspect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  })
  return handleResponse<SandboxResponse>(res)
}
