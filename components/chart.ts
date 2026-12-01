import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { useIsSlideActive } from '@slidev/client'

/** Shared helpers for the animated benchmark charts. */

export type CsvRow = Readonly<Record<string, string>>

/** Parses a benchmark CSV (header line, comma separated, no quoting). */
export function parseCsv(raw: string): CsvRow[] {
  const [header, ...lines] = raw.trim().split(/\r?\n/)
  const cols = header.split(',')
  return lines.map((line) => {
    const cells = line.split(',')
    return Object.fromEntries(cols.map((col, i) => [col, cells[i] ?? '']))
  })
}

/** Rows of a benchmark run that finished (skipped runs have no numbers). */
export const okRows = (raw: string) => parseCsv(raw).filter(row => row.status === 'ok')

const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 })

/** Short count for slides: 10000000 → "10M", 2500000 → "2.5M", 156250 → "156.25K". */
export const compactCount = (n: number) => COMPACT.format(n)

/** SVG path through the given points, in user units. */
export const linePath = (points: readonly { x: number, y: number }[]) =>
  points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('')

/**
 * True only while this slide is shown, and never on the first paint, so that
 * entry transitions play when the slide appears instead of while it preloads.
 */
export function useSlideShown(): Readonly<Ref<boolean>> {
  const isActive = useIsSlideActive()
  const isReady = ref(false)
  let frame = 0

  onMounted(() => {
    // Two frames: the hidden state must be painted before switching to shown.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => (isReady.value = true))
    })
  })
  onBeforeUnmount(() => cancelAnimationFrame(frame))

  return computed(() => isReady.value && isActive.value)
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Follows `target`, easing towards each new value over `durationMs`. Used for
 * axis limits: SVG path data cannot be transitioned by CSS in every browser,
 * so paths are recomputed from the tweened value on each frame instead.
 */
export function useTweened(target: Readonly<Ref<number>>, durationMs: number): Readonly<Ref<number>> {
  const value = ref(target.value)
  let frame = 0

  watch(target, (to) => {
    cancelAnimationFrame(frame)
    if (prefersReducedMotion()) {
      value.value = to
      return
    }
    const from = value.value
    let start: number | undefined
    const tick = (now: number) => {
      // Timed from the first frame: a frame timestamp can predate this watcher.
      start ??= now
      const t = Math.min((now - start) / durationMs, 1)
      value.value = from + (to - from) * easeInOut(t)
      if (t < 1)
        frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  })
  onBeforeUnmount(() => cancelAnimationFrame(frame))

  return value
}

/** Smallest "round" tick step that splits `range` into at most `maxTicks` parts. */
export function niceStep(range: number, maxTicks: number): number {
  const raw = range / maxTicks
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const factor = [1, 2, 5, 10].find(f => f * magnitude >= raw) ?? 10
  return factor * magnitude
}
