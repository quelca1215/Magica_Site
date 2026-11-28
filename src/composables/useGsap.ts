import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

let pluginRegistered = false

export function ensureGsapRegistered() {
  if (!pluginRegistered) {
    gsap.registerPlugin(ScrollTrigger)
    pluginRegistered = true
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function canAnimateSvg(): boolean {
  if (typeof document === 'undefined') return false
  try {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    const baseVal = (path as unknown as { transform?: { baseVal?: { consolidate?: unknown } } })
      .transform?.baseVal
    return typeof baseVal?.consolidate === 'function'
  } catch {
    return false
  }
}

export interface RevealOptions {
  distance?: number
  duration?: number
  stagger?: number
  delay?: number
  ease?: string
  scale?: number
  rootMargin?: string
  threshold?: number
  once?: boolean
}

/**
 * Anima elementos con GSAP a medida que entran en el viewport (scroll reveal).
 * En entornos de test o con prefers-reduced-motion se resuelve de inmediato sin bloquear.
 */
export function setupScrollReveal(
  elements: Element[] | NodeListOf<Element>,
  options: RevealOptions = {},
): () => void {
  const elList = Array.from(elements)
  if (elList.length === 0) return () => {}

  if (prefersReducedMotion() || typeof window === 'undefined') {
    for (const el of elList) {
      if (el instanceof HTMLElement) {
        el.style.opacity = '1'
        el.style.transform = 'none'
      }
    }
    return () => {}
  }

  const {
    distance = 28,
    duration = 0.5,
    ease = 'power3.out',
    scale = 0.96,
    rootMargin = '0px 0px -40px 0px',
    threshold = 0.12,
  } = options

  // Si IntersectionObserver no está disponible (ej. entornos simplificados)
  if (typeof window.IntersectionObserver === 'undefined') {
    gsap.fromTo(
      elList,
      { opacity: 0, y: distance, scale },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration,
        stagger: options.stagger ?? 0.04,
        ease,
        clearProps: 'transform,opacity',
      },
    )
    return () => {
      gsap.killTweensOf(elList)
    }
  }

  // Marcar estado inicial de entrada
  for (const el of elList) {
    gsap.set(el, { opacity: 0, y: distance, scale })
  }

  const observer = new IntersectionObserver(
    (entries) => {
      // Agrupar elementos que entraron al mismo tiempo para hacer stagger
      const visibleEntries = entries.filter((e) => e.isIntersecting)
      if (visibleEntries.length === 0) return

      const targets = visibleEntries.map((e) => e.target)
      for (const target of targets) {
        observer.unobserve(target)
      }

      gsap.to(targets, {
        opacity: 1,
        y: 0,
        scale: 1,
        duration,
        stagger: 0.06,
        ease,
        clearProps: 'transform,opacity',
      })
    },
    {
      rootMargin,
      threshold,
    },
  )

  for (const el of elList) {
    observer.observe(el)
  }

  return () => {
    observer.disconnect()
    gsap.killTweensOf(elList)
  }
}

export { gsap, ScrollTrigger }
