'use client'

import { motion } from 'framer-motion'
import { ShieldCheck } from 'lucide-react'

export function HeroShield3D() {
  return (
    <div
      style={{ perspective: '900px' }}
      className="relative flex h-[220px] w-[220px] items-center justify-center"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -z-10 h-52 w-52 rounded-full bg-indigo-500/25 blur-[70px]"
      />

      <motion.div
        animate={{ y: [0, -8, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        style={{ transformStyle: 'preserve-3d' }}
        className="flex items-center justify-center"
      >
        <motion.div
          animate={{ rotateY: [0, 360] }}
          transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
          style={{ transformStyle: 'preserve-3d' }}
          className="relative flex items-center justify-center"
        >
          <div
            aria-hidden="true"
            style={{ transform: 'translateZ(-30px)', filter: 'blur(6px)' }}
            className="pointer-events-none absolute flex items-center justify-center"
          >
            <ShieldCheck size={96} className="text-indigo-500/30" />
          </div>

          <div
            style={{ transform: 'translateZ(0px)' }}
            className="flex items-center justify-center rounded-3xl border border-indigo-400/40 bg-gradient-to-br from-indigo-500/10 to-violet-500/10 p-6 backdrop-blur-sm"
          >
            <div className="size-16" aria-hidden="true" />
          </div>

          <div
            style={{
              transform: 'translateZ(30px)',
              filter: 'drop-shadow(0 0 20px rgba(129, 140, 248, 0.5))',
            }}
            className="pointer-events-none absolute flex items-center justify-center"
          >
            <ShieldCheck size={64} className="text-indigo-200" />
          </div>
        </motion.div>
      </motion.div>
    </div>
  )
}
