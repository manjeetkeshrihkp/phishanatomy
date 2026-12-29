'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ExtensionPopup,
  type ExtensionPopupReport,
  type ExtensionStatus,
} from '@/components/ExtensionPopup'

const MOCK_REPORT: ExtensionPopupReport = {
  risk_badge: 'HIGH',
  final_score: 0.87,
  red_flags: [
    {
      type: 'Sender domain spoofing',
      quote: 'From: security@paypa1-secure.com',
      source: 'rule',
    },
    {
      type: 'Credential harvesting language',
      quote: 'Please enter your password to restore access within 24 hours.',
      source: 'model',
    },
    {
      type: 'Lookalike sign-in domain',
      quote: 'hxxps://paypa1-secure.com/login',
      source: 'both',
    },
  ],
}

export function ExtensionPopupDemo({
  initialStatus = 'idle',
}: {
  initialStatus?: ExtensionStatus
}) {
  const [status, setStatus] = useState<ExtensionStatus>(initialStatus)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [])

  function handleScan() {
    setStatus('scanning')
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => setStatus('done'), 2000)
  }

  return (
    <ExtensionPopup
      status={status}
      report={status === 'done' ? MOCK_REPORT : undefined}
      onScan={handleScan}
    />
  )
}
