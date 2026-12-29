'use client'

import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion'
import { cn } from '@/lib/utils'

export type TiltCardProps = {
  children: ReactNode
  className?: string
  maxTilt?: number
  perspective?: string
}

const springConfig = { stiffness: 200, damping: 20 }

export function TiltCard({
  children,
  className,
  maxTilt = 6,
  perspective = '900px',
}: TiltCardProps) {
  const [canHover, setCanHover] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(hover: hover)')
    setCanHover(media.matches)

    const onChange = (event: MediaQueryListEvent) => setCanHover(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const x = useMotionValue(0)
  const y = useMotionValue(0)

  const rawRotateX = useTransform(y, [-0.5, 0.5], [maxTilt, -maxTilt])
  const rawRotateY = useTransform(x, [-0.5, 0.5], [-maxTilt, maxTilt])

  const rotateX = useSpring(rawRotateX, springConfig)
  const rotateY = useSpring(rawRotateY, springConfig)

  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    if (!canHover) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const relX = (e.clientX - rect.left) / rect.width - 0.5
    const relY = (e.clientY - rect.top) / rect.height - 0.5
    x.set(relX)
    y.set(relY)
  }

  function handleMouseLeave() {
    x.set(0)
    y.set(0)
  }

  return (
    <div style={{ perspective }}>
      <motion.div
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={
          canHover
            ? { rotateX, rotateY, transformStyle: 'preserve-3d' }
            : { transformStyle: 'preserve-3d' }
        }
        whileHover={
          canHover
            ? { boxShadow: '0 20px 40px -15px rgba(0, 0, 0, 0.45)' }
            : undefined
        }
        className={cn('rounded-2xl', className)}
      >
        {children}
      </motion.div>
    </div>
  )
}
