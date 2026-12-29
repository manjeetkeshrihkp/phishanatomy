import type { ReactNode } from 'react'
import {
  Clock,
  Fingerprint,
  Image as ImageIcon,
  KeyRound,
  User,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'

export type LogoManipulation = {
  detected: boolean
  brand?: string
  tampered?: boolean
  reason?: string
}

export type PhishingAnatomy = {
  sender_analysis: string
  urgency_pressure: string
  credential_harvest: string
  logo_manipulation: LogoManipulation
}

export type AnatomyTableProps = {
  anatomy: PhishingAnatomy
}

const rowClassName =
  'grid grid-cols-[140px_1fr] items-start gap-4 border-b border-white/[0.05] py-4 last:border-b-0 max-sm:grid-cols-1 max-sm:gap-2'

const labelClassName =
  'flex items-center gap-2 text-[10px] tracking-widest text-zinc-500 uppercase'

function LogoValue({ logo }: { logo: LogoManipulation }) {
  if (!logo.detected) {
    return <span className="text-zinc-500 italic">Not detected</span>
  }

  const tampered = Boolean(logo.tampered)

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            'rounded-md border px-2 py-0.5 text-[10px] font-medium tracking-wider uppercase',
            tampered
              ? 'border-red-500/30 bg-red-500/15 text-red-300'
              : 'border-amber-500/30 bg-amber-500/15 text-amber-300',
          )}
        >
          {tampered ? 'TAMPERED' : 'DETECTED · LEGITIMATE'}
        </span>
        {tampered && logo.brand ? (
          <span className="font-medium text-white">{logo.brand}</span>
        ) : null}
      </div>
      {tampered && logo.reason ? (
        <p className="mt-1 text-xs text-zinc-400">{logo.reason}</p>
      ) : null}
    </div>
  )
}

export function AnatomyTable({ anatomy }: AnatomyTableProps) {
  const rows: { icon: LucideIcon; label: string; content: ReactNode }[] = [
    { icon: User, label: 'SENDER', content: anatomy.sender_analysis },
    { icon: Clock, label: 'URGENCY', content: anatomy.urgency_pressure },
    { icon: KeyRound, label: 'CREDENTIALS', content: anatomy.credential_harvest },
    {
      icon: ImageIcon,
      label: 'LOGO',
      content: <LogoValue logo={anatomy.logo_manipulation} />,
    },
  ]

  return (
    <div className="flex w-full flex-col rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-xl transition-all duration-200 hover:border-white/[0.12]">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs tracking-widest text-zinc-500 uppercase">PHISHING ANATOMY</h3>
        <Fingerprint aria-hidden="true" className="size-4 text-indigo-400" />
      </div>

      <dl className="mt-2">
        {rows.map(({ icon: Icon, label, content }) => (
          <div key={label} className={rowClassName}>
            <dt className={labelClassName}>
              <Icon aria-hidden="true" className="size-3.5 shrink-0 text-zinc-400" />
              {label}
            </dt>
            <dd className="min-w-0 text-sm leading-relaxed break-words text-zinc-200">
              {content}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
