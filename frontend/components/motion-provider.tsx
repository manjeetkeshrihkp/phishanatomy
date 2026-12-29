'use client'

import type { ReactNode } from 'react'
import { MotionConfig } from 'framer-motion'
import { defaultTransition } from '@/lib/motion'

export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig transition={defaultTransition} reducedMotion="user">
      {children}
    </MotionConfig>
  )
}
