'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import { Mail, Puzzle, Send, ShieldCheck, Upload, User, X } from 'lucide-react'
import { defaultTransition } from '@/lib/motion'
import { cn } from '@/lib/utils'

function GithubIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-[18px]">
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  )
}

const GMAIL_CONNECTED_STORAGE_KEY = 'phishanatomy_gmail_connected'
const DEMO_USER_STORAGE_KEY = 'phishanatomy_demo_user'

export type NavSection = 'scanner' | 'mailbox' | 'extension'

export type DemoUser = {
  name: string
  email: string
}

export type AppHeaderProps = {
  className?: string
  gmailConnected?: boolean
  onNavigate?: (target: NavSection) => void
}

const navItems: { id: NavSection; label: string; href: string; icon: typeof Upload }[] = [
  { id: 'scanner', label: 'Scanner', href: '#scanner', icon: Upload },
  { id: 'mailbox', label: 'Mailbox', href: '#mailbox', icon: Mail },
  { id: 'extension', label: 'Extension', href: '#extension', icon: Puzzle },
]

export function AppHeader({ className, gmailConnected, onNavigate }: AppHeaderProps) {
  const [storedConnected, setStoredConnected] = useState(false)
  const [activeSection, setActiveSection] = useState<NavSection>('mailbox')
  const [demoUser, setDemoUser] = useState<DemoUser | null>(null)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [demoModalOpen, setDemoModalOpen] = useState(false)
  const [formName, setFormName] = useState('')
  const [formEmail, setFormEmail] = useState('')

  useEffect(() => {
    document.documentElement.style.scrollBehavior = 'smooth'
  }, [])

  useEffect(() => {
    try {
      setStoredConnected(window.localStorage.getItem(GMAIL_CONNECTED_STORAGE_KEY) === '1')
    } catch {
      // Ignore storage access errors
    }
  }, [gmailConnected])

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DEMO_USER_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DemoUser>
        if (parsed && typeof parsed.email === 'string' && typeof parsed.name === 'string') {
          setDemoUser({ name: parsed.name, email: parsed.email })
        }
      }
    } catch {
      // Ignore storage/parse errors
    }
  }, [])

  useEffect(() => {
    if (!accountMenuOpen) return
    function handleOutsideClick() {
      setAccountMenuOpen(false)
    }
    window.addEventListener('click', handleOutsideClick)
    return () => window.removeEventListener('click', handleOutsideClick)
  }, [accountMenuOpen])

  const isConnected = gmailConnected ?? storedConnected

  function handleDisconnect() {
    try {
      window.localStorage.removeItem(GMAIL_CONNECTED_STORAGE_KEY)
    } catch {
      // Ignore storage access errors
    }
    window.location.reload()
  }

  function handleCreateDemoAccount(e: FormEvent) {
    e.preventDefault()
    const name = formName.trim()
    const email = formEmail.trim()
    if (!name || !email) return
    const nextUser: DemoUser = { name, email }
    try {
      window.localStorage.setItem(DEMO_USER_STORAGE_KEY, JSON.stringify(nextUser))
    } catch {
      // Ignore storage errors
    }
    setDemoUser(nextUser)
    setDemoModalOpen(false)
    setAccountMenuOpen(false)
    setFormName('')
    setFormEmail('')
  }

  function handleSignOutDemo() {
    try {
      window.localStorage.removeItem(DEMO_USER_STORAGE_KEY)
    } catch {
      // Ignore storage errors
    }
    setDemoUser(null)
    setAccountMenuOpen(false)
  }

  return (
    <>
      <motion.header
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={defaultTransition}
        className={cn(
          'sticky top-0 z-50 h-16 border-b border-white/[0.08] bg-zinc-950/70 backdrop-blur-xl',
          className,
        )}
      >
        <div className="mx-auto flex h-full w-full max-w-6xl items-center justify-between gap-4 px-6">
          <a
            href="/"
            className="flex items-center gap-2.5 rounded-lg focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none"
          >
            <span className="flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/30 ring-1 ring-white/10">
              <ShieldCheck aria-hidden="true" className="size-4.5" />
            </span>
            <span className="text-base font-semibold tracking-tight text-white">PhishAnatomy</span>
            <span className="rounded-full border border-indigo-500/20 bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[10px] leading-none text-indigo-300">
              BETA
            </span>
          </a>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 rounded-full border border-white/[0.06] bg-white/[0.02] p-1 md:flex"
          >
            {navItems.map(({ id, label, href, icon: Icon }) => {
              const isActive = activeSection === id
              return (
                <a
                  key={id}
                  href={href}
                  onClick={() => {
                    setActiveSection(id)
                    onNavigate?.(id)
                  }}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all duration-200 focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none',
                    isActive
                      ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200'
                      : 'border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:border-white/[0.15] hover:bg-white/[0.06] hover:text-white',
                  )}
                >
                  <Icon aria-hidden="true" className="size-3.5" />
                  {label}
                </a>
              )
            })}
          </nav>

          <div className="flex items-center gap-2">
            {isConnected ? (
              <div className="flex items-center gap-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 text-zinc-200">
                  <span aria-hidden="true" className="size-2 rounded-full bg-emerald-400" />
                  Connected
                </span>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="cursor-pointer text-zinc-500 underline-offset-4 transition-colors hover:text-zinc-300 hover:underline"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  window.location.href = `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000'}/auth/google`
                }}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-lg bg-gradient-to-r from-indigo-500 to-violet-500 px-4 text-sm font-medium text-white shadow-lg shadow-indigo-500/30 transition-shadow hover:shadow-indigo-500/50 focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none"
              >
                Connect Gmail
              </button>
            )}

            <a
              href="https://github.com"
              target="_blank"
              rel="noopener"
              aria-label="GitHub"
              className="inline-flex size-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none"
            >
              <GithubIcon />
            </a>

            <a
              href="https://t.me"
              target="_blank"
              rel="noopener"
              aria-label="Telegram"
              className="inline-flex size-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none"
            >
              <Send aria-hidden="true" size={18} />
            </a>

            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                aria-label="Demo account"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-indigo-400/60 focus-visible:outline-none"
              >
                <User aria-hidden="true" size={18} />
                {demoUser ? (
                  <span className="hidden max-w-[100px] truncate text-xs font-medium text-zinc-200 sm:inline">
                    {demoUser.name}
                  </span>
                ) : null}
              </button>

              {accountMenuOpen ? (
                <div className="absolute top-full right-0 z-40 mt-2 min-w-[220px] rounded-xl border border-white/10 bg-zinc-900/95 p-2 shadow-2xl backdrop-blur-xl">
                  {demoUser ? (
                    <div className="flex flex-col gap-1">
                      <div className="border-b border-white/[0.08] px-2.5 py-2">
                        <p className="truncate text-xs font-medium text-white">{demoUser.name}</p>
                        <p className="truncate text-[11px] text-zinc-400">{demoUser.email}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false)
                          setFormName(demoUser.name)
                          setFormEmail(demoUser.email)
                          setDemoModalOpen(true)
                        }}
                        className="w-full cursor-pointer rounded-lg px-2.5 py-2 text-left text-xs text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white"
                      >
                        Switch account
                      </button>
                      <button
                        type="button"
                        onClick={handleSignOutDemo}
                        className="w-full cursor-pointer rounded-lg px-2.5 py-2 text-left text-xs text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-red-300"
                      >
                        Sign out
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      <p className="px-2.5 py-1.5 text-xs font-medium text-zinc-400">
                        Demo account
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false)
                          setDemoModalOpen(true)
                        }}
                        className="w-full cursor-pointer rounded-lg bg-indigo-500/15 px-2.5 py-2 text-left text-xs font-medium text-indigo-200 transition-colors hover:bg-indigo-500/25"
                      >
                        Sign in
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </motion.header>

      {demoModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-account-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/[0.08] bg-zinc-950/95 p-6 shadow-2xl backdrop-blur-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="demo-account-title" className="text-base font-semibold text-white">
                  Create demo account
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  This is a hackathon demo. No password. Data is stored in your browser only.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setDemoModalOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>

            <form onSubmit={handleCreateDemoAccount} className="mt-4 flex flex-col gap-3">
              <div>
                <label htmlFor="demo-name" className="mb-1 block text-xs text-zinc-400">
                  Name
                </label>
                <input
                  id="demo-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="h-9 w-full rounded-lg border border-white/10 bg-zinc-900/60 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500/50 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="demo-email" className="mb-1 block text-xs text-zinc-400">
                  Email
                </label>
                <input
                  id="demo-email"
                  type="email"
                  required
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="alex@example.com"
                  className="h-9 w-full rounded-lg border border-white/10 bg-zinc-900/60 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500/50 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="mt-2 inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-lg bg-gradient-to-r from-indigo-500 to-violet-500 text-xs font-medium text-white shadow-lg shadow-indigo-500/30 transition-shadow hover:shadow-indigo-500/50"
              >
                Create account
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </>
  )
}
