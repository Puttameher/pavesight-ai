import { createElement, useEffect, useRef } from 'react'
import { useMotionValueEvent, useReducedMotion, useSpring } from 'framer-motion'

export const SPRING_CRISP = {
  type: 'spring' as const,
  stiffness: 440,
  damping: 34,
  mass: 0.9,
}

export const SPRING_PANEL = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 30,
  mass: 1,
}

export const SPRING_TICKER = {
  stiffness: 180,
  damping: 26,
  mass: 0.8,
}

export const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const

export interface AnimatedNumberProps {
  value: number
  format?: (v: number) => string
  className?: string
}

function defaultFormat(v: number): string {
  return Math.round(v).toLocaleString()
}

function sanitizeNumber(v: number): number {
  return Number.isFinite(v) ? v : 0
}

export function AnimatedNumber({
  value,
  format = defaultFormat,
  className,
}: AnimatedNumberProps) {
  const safeValue = sanitizeNumber(value)
  const shouldReduceMotion = useReducedMotion()
  const spring = useSpring(safeValue, SPRING_TICKER)
  const spanRef = useRef<HTMLSpanElement | null>(null)
  const formatRef = useRef(format)
  const targetRef = useRef(safeValue)
  const initialTextRef = useRef<string>(format(safeValue))

  formatRef.current = format
  targetRef.current = safeValue

  useEffect(() => {
    if (shouldReduceMotion) {
      spring.jump(safeValue)
      if (spanRef.current) {
        spanRef.current.textContent = formatRef.current(safeValue)
      }
      return
    }
    spring.set(safeValue)
    if (spanRef.current) {
      const current = sanitizeNumber(spring.get())
      const clamped = targetRef.current >= 0 ? Math.max(0, current) : current
      spanRef.current.textContent = formatRef.current(clamped)
    }
  }, [safeValue, shouldReduceMotion, spring, format])

  useMotionValueEvent(spring, 'change', (latest) => {
    if (!spanRef.current) return
    const current = sanitizeNumber(latest)
    const clamped = targetRef.current >= 0 ? Math.max(0, current) : current
    spanRef.current.textContent = formatRef.current(clamped)
  })

  const classes = className ? `tabular-nums ${className}` : 'tabular-nums'
  return createElement('span', { ref: spanRef, className: classes }, initialTextRef.current)
}
