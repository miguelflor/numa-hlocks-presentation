<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useIsSlideActive } from '@slidev/client'
import rawCsv from '../data/hclh_bench_wait_times.csv?raw'

/**
 * HCLH throughput against the combining delay, one curve per thread count,
 * all on the same axes (split placement).
 *
 *   step k  curves 0..k are drawn; curve k is the current one. The y axis
 *           rescales to fit the visible curves while curve k draws itself,
 *           then a dotted line marks its best delay.
 *   last    every curve fades back and the best delays are emphasised, on the
 *           lines and in the legend.
 *
 * The slide must declare `clicks: 6` (the number of curves).
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

interface Point {
  /** Combining delay, in µs. */
  us: number
  /** Throughput, in millions of acquisitions per second. */
  mops: number
}

interface Series {
  threads: number
  color: string
  points: readonly Point[]
  best: Point
  /** Throughput with no combining delay. */
  base: number
}

const COLORS = ['#0ea5e9', '#6366f1', '#a855f7', '#ec4899', '#f97316', '#16a34a'] as const

function parseSeries(csv: string): Series[] {
  const [header, ...lines] = csv.trim().split('\n')
  const cols = header.split(',')
  const col = (row: string[], name: string) => row[cols.indexOf(name)]

  const byThreads = new Map<number, Point[]>()
  for (const line of lines) {
    const row = line.split(',')
    if (col(row, 'status') !== 'ok')
      continue
    const threads = Number(col(row, 'threads'))
    const point = { us: Number(col(row, 'wait_ns')) / 1000, mops: Number(col(row, 'mops_per_s')) }
    byThreads.set(threads, [...(byThreads.get(threads) ?? []), point])
  }

  return [...byThreads.entries()]
    .sort(([a], [b]) => a - b)
    .map(([threads, unsorted], i) => {
      const points = unsorted.sort((a, b) => a.us - b.us)
      return {
        threads,
        color: COLORS[i % COLORS.length],
        points,
        best: points.reduce((best, p) => (p.mops > best.mops ? p : best)),
        base: points.find(p => p.us === 0)?.mops ?? points[0].mops,
      }
    })
}

const SERIES = parseSeries(rawCsv)
const X_MAX = Math.max(...SERIES.flatMap(s => s.points.map(p => p.us)))

// ---------------------------------------------------------------------------
// Geometry, in SVG user units
// ---------------------------------------------------------------------------

const VIEW_W = 920
const VIEW_H = 380
const PLOT = { x: 64, y: 16, w: 620, h: 300 }
const PLOT_BOTTOM = PLOT.y + PLOT.h
const LEGEND = { x: 720, y: 28, gap: 54, w: 190 }
const X_TICK_STEP = 10
const Y_TICK_STEP = 0.5
/** Free space above the highest visible peak, as a fraction of it. */
const HEADROOM = 1.1

const RESCALE_MS = 800

const xScale = (us: number) => PLOT.x + (us / X_MAX) * PLOT.w
const X_TICKS = Array.from({ length: Math.floor(X_MAX / X_TICK_STEP) + 1 }, (_, i) => i * X_TICK_STEP)

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const isActive = useIsSlideActive()
/** False until the first paint, so the first curve animates instead of popping in. */
const isReady = ref(false)

/** Number of curves on screen. Nothing is drawn while the slide is not shown. */
const shown = computed(() =>
  isReady.value && isActive.value ? Math.min(props.step + 1, SERIES.length) : 0,
)

/** One click after the last curve: emphasise every best delay. */
const isSummary = computed(() => isReady.value && isActive.value && props.step >= SERIES.length)

/** The y axis fits the visible curves, or the first one before anything is drawn. */
const targetYMax = computed(() => {
  const visible = SERIES.slice(0, Math.max(shown.value, 1))
  const peak = Math.max(...visible.map(s => s.best.mops))
  return Math.ceil((peak * HEADROOM) / Y_TICK_STEP) * Y_TICK_STEP
})

/** Animated towards `targetYMax`; every path is recomputed from it each frame. */
const yMax = ref(targetYMax.value)
let frame = 0

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

watch(targetYMax, (to) => {
  cancelAnimationFrame(frame)
  if (prefersReducedMotion()) {
    yMax.value = to
    return
  }
  const from = yMax.value
  let start: number | undefined
  const tick = (now: number) => {
    // Timed from the first frame: a frame timestamp can predate this watcher.
    start ??= now
    const t = Math.min((now - start) / RESCALE_MS, 1)
    yMax.value = from + (to - from) * easeInOut(t)
    if (t < 1)
      frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
})

onMounted(() => {
  // Two frames: the hidden state must be painted before switching to visible.
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => (isReady.value = true))
  })
})
onBeforeUnmount(() => cancelAnimationFrame(frame))

const yScale = (mops: number) => PLOT_BOTTOM - (mops / yMax.value) * PLOT.h

const yTicks = computed(() =>
  Array.from({ length: Math.floor(yMax.value / Y_TICK_STEP + 1e-9) + 1 }, (_, i) => i * Y_TICK_STEP),
)

const paths = computed(() =>
  SERIES.map(s =>
    s.points
      .map((p, i) => `${i ? 'L' : 'M'}${xScale(p.us).toFixed(1)},${yScale(p.mops).toFixed(1)}`)
      .join(''),
  ),
)

const peaks = computed(() => SERIES.map(s => ({ x: xScale(s.best.us), y: yScale(s.best.mops) })))

const stateClass = (i: number) => ({
  'is-visible': i < shown.value,
  'is-current': i === shown.value - 1 && !isSummary.value,
})

const gain = (s: Series) => Math.round((s.best.mops / s.base - 1) * 100)

const clipId = `delay-plot-${useId()}`
</script>

<template>
  <div class="delay-tuning">
    <svg
      :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
      :class="{ 'is-summary': isSummary }"
      role="img"
      aria-label="HCLH throughput against the combining delay"
    >
      <defs>
        <clipPath :id="clipId">
          <rect :x="PLOT.x" :y="PLOT.y - 8" :width="PLOT.w + 8" :height="PLOT.h + 8" />
        </clipPath>
      </defs>

      <!-- Axes -------------------------------------------------------------->
      <g class="grid">
        <g v-for="v in yTicks" :key="v">
          <line :x1="PLOT.x" :x2="PLOT.x + PLOT.w" :y1="yScale(v)" :y2="yScale(v)" />
          <text class="tick" :x="PLOT.x - 10" :y="yScale(v)" text-anchor="end" dominant-baseline="middle">
            {{ v.toFixed(1) }}
          </text>
        </g>
        <text
          v-for="us in X_TICKS"
          :key="us"
          class="tick"
          :x="xScale(us)"
          :y="PLOT_BOTTOM + 20"
          text-anchor="middle"
        >
          {{ us }}
        </text>
      </g>
      <line class="axis" :x1="PLOT.x" :x2="PLOT.x + PLOT.w" :y1="PLOT_BOTTOM" :y2="PLOT_BOTTOM" />
      <line class="axis" :x1="PLOT.x" :x2="PLOT.x" :y1="PLOT.y" :y2="PLOT_BOTTOM" />
      <text class="axis-label" :x="PLOT.x + PLOT.w / 2" :y="PLOT_BOTTOM + 46" text-anchor="middle">
        combining delay (µs)
      </text>
      <text
        class="axis-label"
        :transform="`translate(18 ${PLOT.y + PLOT.h / 2}) rotate(-90)`"
        text-anchor="middle"
      >
        Mops/s
      </text>

      <!-- Best-delay lines, behind the curves -------------------------------->
      <line
        v-for="(s, i) in SERIES"
        :key="`max-${s.threads}`"
        class="max-line"
        :class="stateClass(i)"
        :style="{ stroke: s.color }"
        :x1="peaks[i].x"
        :x2="peaks[i].x"
        :y1="PLOT_BOTTOM"
        :y2="PLOT.y"
      />

      <!-- Curves ------------------------------------------------------------->
      <g :clip-path="`url(#${clipId})`">
        <path
          v-for="(s, i) in SERIES"
          :key="`curve-${s.threads}`"
          class="curve"
          :class="stateClass(i)"
          :style="{ stroke: s.color }"
          :d="paths[i]"
          pathLength="1"
        />
      </g>

      <!-- Peaks and the current label ---------------------------------------->
      <circle
        v-for="(s, i) in SERIES"
        :key="`peak-${s.threads}`"
        class="peak"
        :class="stateClass(i)"
        :style="{ fill: s.color }"
        :cx="peaks[i].x"
        :cy="peaks[i].y"
        r="8"
      />
      <text
        v-for="(s, i) in SERIES"
        :key="`label-${s.threads}`"
        class="best-label"
        :class="stateClass(i)"
        :x="peaks[i].x + 12"
        :y="peaks[i].y - 14"
      >
        <tspan class="strong" :style="{ fill: s.color }">{{ s.best.us }} µs</tspan>
        <tspan> · {{ s.best.mops.toFixed(2) }} Mops/s</tspan>
      </text>

      <!-- Legend ------------------------------------------------------------->
      <rect
        class="legend-highlight"
        :x="LEGEND.x - 16"
        :y="LEGEND.y - 22"
        :width="LEGEND.w"
        :height="SERIES.length * LEGEND.gap + 8"
        rx="12"
      />
      <g
        v-for="(s, i) in SERIES"
        :key="`legend-${s.threads}`"
        class="legend"
        :class="stateClass(i)"
        :transform="`translate(${LEGEND.x} ${LEGEND.y + i * LEGEND.gap})`"
      >
        <line x1="0" x2="26" y1="0" y2="0" :style="{ stroke: s.color }" />
        <text class="legend-title" x="36" y="0" dominant-baseline="middle">{{ s.threads }} threads</text>
        <text class="legend-best" x="36" y="22" dominant-baseline="middle">
          <tspan class="legend-delay" :style="{ fill: s.color }">{{ s.best.us }} µs</tspan>
          <tspan v-if="s.best.us" class="legend-gain"> +{{ gain(s) }}%</tspan>
        </text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.delay-tuning {
  --ink: #1e293b;
  --slate: #475569;
  --grid: #e2e8f0;
  /* Curve draw-in, and when the best-delay marker starts (before the curve ends). */
  --draw-ms: 1400ms;
  --marker-ms: 800ms;

  display: flex;
  flex-direction: column;
  align-items: center;
}

svg {
  width: 100%;
  max-width: 920px;
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
}

/* Axes ---------------------------------------------------------------------- */
.grid line {
  stroke: var(--grid);
  stroke-width: 1;
}

.axis {
  stroke: var(--slate);
  stroke-width: 1.5;
}

.tick {
  fill: var(--slate);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.axis-label {
  fill: var(--ink);
  font-size: 14px;
  font-weight: 600;
}

/* Series -------------------------------------------------------------------- */
/* Hidden by default; older curves stay visible but fade back. */
.curve,
.max-line,
.peak,
.best-label,
.legend {
  opacity: 0;
  transition: opacity 400ms;
}

.is-visible {
  opacity: 0.35;
}

.is-current {
  opacity: 1;
}

.curve {
  fill: none;
  stroke-width: 3;
  stroke-linejoin: round;
  stroke-linecap: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  transition:
    stroke-dashoffset 400ms ease-in,
    opacity 400ms;
}

.curve.is-visible {
  stroke-dashoffset: 0;
  transition:
    stroke-dashoffset var(--draw-ms) ease-in-out,
    opacity 400ms;
}

.max-line {
  /* Long, thick dashes so the lines read from the back of a classroom. */
  stroke-width: 4.5;
  stroke-linecap: round;
  stroke-dasharray: 10 8;
  transform: scaleY(0);
  transform-box: fill-box;
  transform-origin: bottom;
  transition:
    transform 300ms,
    opacity 300ms;
}

.max-line.is-visible {
  /* Older best-delay lines stay readable: together they show the trend. */
  opacity: 0.85;
  transform: scaleY(1);
}

.max-line.is-current {
  opacity: 1;
}

.max-line.is-visible.is-current {
  transition:
    transform 300ms ease-out var(--marker-ms),
    opacity 200ms var(--marker-ms);
}

.peak {
  stroke: white;
  stroke-width: 2;
  transform: scale(0);
  transform-box: fill-box;
  transform-origin: center;
  transition:
    transform 300ms,
    opacity 300ms;
}

.peak.is-visible {
  transform: scale(1);
}

.peak.is-current {
  transition:
    transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1) calc(var(--marker-ms) + 250ms),
    opacity 200ms calc(var(--marker-ms) + 250ms);
}

/* Only the current curve keeps its label; older ones are in the legend. */
.best-label {
  fill: var(--ink);
  font-size: 15px;
  paint-order: stroke;
  stroke: white;
  stroke-width: 5px;
  stroke-linejoin: round;
  transition: opacity 250ms;
}

.best-label.is-visible:not(.is-current) {
  opacity: 0;
}

.best-label.is-current {
  transition: opacity 300ms calc(var(--marker-ms) + 300ms);
}

.strong {
  font-weight: 700;
}

.legend line {
  stroke-width: 4;
  stroke-linecap: round;
}

.legend-title {
  fill: var(--ink);
  font-size: 15px;
  font-weight: 600;
}

.legend-best {
  fill: var(--slate);
}

.legend-delay {
  font-size: 20px;
  font-weight: 800;
  transition: font-size 400ms;
}

.legend-gain {
  font-size: 14px;
}

.legend.is-visible {
  opacity: 0.55;
}

.legend.is-current {
  opacity: 1;
}

/* Summary: the best delays are what the CLH comparison uses ---------------- */
.legend-highlight {
  fill: #fef3c7;
  stroke: #f59e0b;
  stroke-width: 2;
  opacity: 0;
  transition: opacity 400ms;
}

.is-summary .legend-highlight,
.is-summary .legend.is-visible,
.is-summary .peak.is-visible,
.is-summary .max-line.is-visible {
  opacity: 1;
}

.is-summary .curve.is-visible {
  opacity: 0.15;
}

.is-summary .max-line.is-visible {
  stroke-width: 7;
}

.is-summary .legend-delay {
  font-size: 24px;
}

@media (prefers-reduced-motion: reduce) {
  .curve,
  .curve.is-visible,
  .max-line,
  .max-line.is-visible.is-current,
  .peak,
  .peak.is-current,
  .best-label,
  .best-label.is-current,
  .legend,
  .legend-delay,
  .legend-highlight {
    transition: none;
  }
}
</style>
