import type { Transition, Variants } from 'framer-motion'

export const defaultTransition: Transition = {
  duration: 0.3,
  ease: 'easeOut',
}

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: defaultTransition },
}

export const staggerContainer: Variants = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.08, delayChildren: 0.04 },
  },
}

export const cardHover = { y: -4 }
