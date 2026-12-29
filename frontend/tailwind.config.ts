import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#09090b',
        brand: {
          indigo: '#6366f1',
          violet: '#8b5cf6',
        },
        risk: {
          high: '#ef4444',
          medium: '#fbbf24',
          low: '#10b981',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 40px -12px rgb(99 102 241 / 0.5)',
        'glow-sm': '0 0 24px -8px rgb(99 102 241 / 0.45)',
        'glow-violet': '0 0 40px -12px rgb(139 92 246 / 0.5)',
        'glow-high': '0 0 24px -4px rgb(239 68 68 / 0.2)',
        'glow-medium': '0 0 24px -4px rgb(251 191 36 / 0.2)',
        'glow-low': '0 0 24px -4px rgb(16 185 129 / 0.2)',
      },
    },
  },
  plugins: [],
}

export default config
