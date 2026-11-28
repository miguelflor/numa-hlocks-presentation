<script setup lang="ts">
import { computed, useId } from 'vue'
import clhCsv from '../data/clh_bench_times.csv?raw'
import hclhCsv from '../data/hclh_bench_times.csv?raw'
import pthreadCsv from '../data/pthread_bench_times.csv?raw'
import { linePath, niceStep, okRows, useSlideShown, useTweened } from './chart'

/**
 * Throughput against thread count for CLH, HCLH (best combining delay per
 * thread count) and pthread_mutex_t, threads split across both sockets.
 *
 *   0  CLH draws itself.
 *   1  HCLH draws over it; its speedup over CLH is shown at each thread count.
 *   2  pthread_mutex_t draws and the y axis rescales to fit it.
 *
 * The slide must declare `clicks: 2` (one less than the number of locks).
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

const PLACEMENT = 'split'
const THREADS = [2, 4, 8, 16, 32, 64] as const

interface Lock {
  name: string
  note: string
  color: string
  /** Mops/s for each entry of THREADS. */
  mops: readonly number[]
}

function loadLock(name: string, note: string, color: string, csv: string): Lock {
  const byThreads = new Map(
    okRows(csv)
      .filter(row => row.placement === PLACEMENT)
      .map(row => [Number(row.threads), Number(row.mops_per_s)]),
  )
  const mops = THREADS.map((t) => {
    const value = byThreads.get(t)
    if (value === undefined)
      throw new Error(`${name}: no ${PLACEMENT} result for ${t} threads`)
    return value
  })
  return { name, note, color, mops }
}

/** In the order they are drawn. */
const LOCKS = [
  loadLock('CLH', 'flat FIFO queue', '#eb6834', clhCsv),
  loadLock('HCLH', 'best delay per count', '#2a78d6', hclhCsv),
  loadLock('pthread_mutex_t', 'baseline', '#1baf7a', pthreadCsv),
] as const
const [CLH, HCLH] = LOCKS

const speedups = THREADS.map((_, i) => HCLH.mops[i] / CLH.mops[i])

// ---------------------------------------------------------------------------
// Geometry, in SVG user units
// ---------------------------------------------------------------------------

const VIEW_W = 920
const VIEW_H = 380
const PLOT = { x: 64, y: 16, w: 620, h: 300 }
const PLOT_BOTTOM = PLOT.y + PLOT.h
/** Space between the y axis and the first thread count (and after the last). */
const X_PAD = 36
const LEGEND = { x: 720, y: 28, gap: 54 }
/** Free space above the highest visible point, as a fraction of it. */
const HEADROOM = 1.1
const MAX_Y_TICKS = 5

const RESCALE_MS = 800

/** Thread counts are powers of two, so they are evenly spaced (log scale). */
const xScale = (i: number) => PLOT.x + X_PAD + (i / (THREADS.length - 1)) * (PLOT.w - 2 * X_PAD)

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const isShown = useSlideShown()

/** Number of locks on screen. Nothing is drawn while the slide is not shown. */
const shown = computed(() => (isShown.value ? Math.min(props.step + 1, LOCKS.length) : 0))

/** The y axis fits the visible locks, or the first one before anything is drawn. */
const targetYMax = computed(() => {
  const visible = LOCKS.slice(0, Math.max(shown.value, 1))
  const top = Math.max(...visible.flatMap(lock => lock.mops)) * HEADROOM
  const step = niceStep(top, MAX_Y_TICKS)
  return Math.ceil(top / step) * step
})

const yMax = useTweened(targetYMax, RESCALE_MS)

const yScale = (mops: number) => PLOT_BOTTOM - (mops / yMax.value) * PLOT.h

/** Follows the animated limit, so there are never more than a few ticks. */
const yTicks = computed(() => {
  const step = niceStep(yMax.value, MAX_Y_TICKS)
  const count = Math.floor(yMax.value / step + 1e-9) + 1
  return Array.from({ length: count }, (_, i) => ({ value: i * step, label: String(+(i * step).toFixed(1)) }))
})

const points = computed(() =>
  LOCKS.map(lock => lock.mops.map((m, i) => ({ x: xScale(i), y: yScale(m) }))),
)
const paths = computed(() => points.value.map(linePath))

const stateClass = (i: number) => ({
  'is-visible': i < shown.value,
  'is-current': i === shown.value - 1,
})

/** Speedup labels belong to the HCLH step only. */
const showSpeedups = computed(() => shown.value === LOCKS.indexOf(HCLH) + 1)

const clipId = `lock-plot-${useId()}`
</script>

<template>
  <div class="lock-comparison">
    <svg
      :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
      role="img"
      aria-label="Throughput of CLH, HCLH and pthread_mutex_t against the number of threads"
    >
      <defs>
        <clipPath :id="clipId">
          <rect :x="PLOT.x" :y="PLOT.y - 10" :width="PLOT.w" :height="PLOT.h + 20" />
        </clipPath>
      </defs>

      <!-- Axes -------------------------------------------------------------->
      <g class="grid">
        <g v-for="tick in yTicks" :key="tick.value">
          <line :x1="PLOT.x" :x2="PLOT.x + PLOT.w" :y1="yScale(tick.value)" :y2="yScale(tick.value)" />
          <text class="tick" :x="PLOT.x - 10" :y="yScale(tick.value)" text-anchor="end" dominant-baseline="middle">
            {{ tick.label }}
          </text>
        </g>
        <g v-for="(t, i) in THREADS" :key="t">
          <line class="thread-guide" :x1="xScale(i)" :x2="xScale(i)" :y1="PLOT.y" :y2="PLOT_BOTTOM" />
          <text class="tick" :x="xScale(i)" :y="PLOT_BOTTOM + 20" text-anchor="middle">{{ t }}</text>
        </g>
      </g>
      <line class="axis" :x1="PLOT.x" :x2="PLOT.x + PLOT.w" :y1="PLOT_BOTTOM" :y2="PLOT_BOTTOM" />
      <line class="axis" :x1="PLOT.x" :x2="PLOT.x" :y1="PLOT.y" :y2="PLOT_BOTTOM" />
      <text class="axis-label" :x="PLOT.x + PLOT.w / 2" :y="PLOT_BOTTOM + 46" text-anchor="middle">
        threads (split across 2 sockets)
      </text>
      <text
        class="axis-label"
        :transform="`translate(18 ${PLOT.y + PLOT.h / 2}) rotate(-90)`"
        text-anchor="middle"
      >
        Mops/s
      </text>

      <!-- Locks -------------------------------------------------------------->
      <g :clip-path="`url(#${clipId})`">
        <g
          v-for="(lock, l) in LOCKS"
          :key="lock.name"
          class="lock"
          :class="stateClass(l)"
          :style="{ '--color': lock.color }"
        >
          <path class="curve" :d="paths[l]" pathLength="1" />
          <circle
            v-for="(p, i) in points[l]"
            :key="THREADS[i]"
            class="dot"
            :style="{ '--frac': i / (THREADS.length - 1) }"
            :cx="p.x"
            :cy="p.y"
            r="7"
          />
        </g>
      </g>

      <!-- HCLH speedup over CLH ---------------------------------------------->
      <g class="speedups" :class="{ 'is-visible': showSpeedups }">
        <text
          v-for="(s, i) in speedups"
          :key="THREADS[i]"
          class="speedup"
          :style="{ '--frac': i / (THREADS.length - 1) }"
          :x="points[1][i].x"
          :y="points[1][i].y - 16"
          text-anchor="middle"
        >
          ×{{ s.toFixed(2) }}
        </text>
      </g>

      <!-- Legend ------------------------------------------------------------->
      <g
        v-for="(lock, l) in LOCKS"
        :key="`legend-${lock.name}`"
        class="legend"
        :class="stateClass(l)"
        :transform="`translate(${LEGEND.x} ${LEGEND.y + l * LEGEND.gap})`"
      >
        <line x1="0" x2="26" y1="0" y2="0" :style="{ stroke: lock.color }" />
        <text class="legend-title" x="36" y="0" dominant-baseline="middle">{{ lock.name }}</text>
        <text class="legend-note" x="36" y="20" dominant-baseline="middle">{{ lock.note }}</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.lock-comparison {
  --ink: #1e293b;
  --slate: #475569;
  --grid: #e2e8f0;
  --draw-ms: 1400ms;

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

.grid .thread-guide {
  stroke-dasharray: 4 6;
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

/* Locks --------------------------------------------------------------------- */
/* Hidden by default; older locks stay visible but fade back a little. */
.lock,
.legend {
  opacity: 0;
  transition: opacity 400ms;
}

.lock.is-visible {
  opacity: 0.6;
}

.legend.is-visible {
  opacity: 0.7;
}

.lock.is-current,
.legend.is-current {
  opacity: 1;
}

.curve {
  fill: none;
  stroke: var(--color);
  stroke-width: 4;
  stroke-linejoin: round;
  stroke-linecap: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  transition: stroke-dashoffset 400ms ease-in;
}

.is-visible .curve {
  stroke-dashoffset: 0;
  transition: stroke-dashoffset var(--draw-ms) linear;
}

/* Each dot pops in as the line reaches its thread count. */
.dot {
  fill: var(--color);
  stroke: white;
  stroke-width: 2;
  transform: scale(0);
  transform-box: fill-box;
  transform-origin: center;
  transition: transform 200ms;
}

.is-visible .dot {
  transform: scale(1);
}

.is-current .dot {
  transition: transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1) calc(var(--frac) * var(--draw-ms));
}

/* Speedups ------------------------------------------------------------------ */
.speedup {
  fill: #2a78d6;
  font-size: 16px;
  font-weight: 800;
  paint-order: stroke;
  stroke: white;
  stroke-width: 5px;
  stroke-linejoin: round;
  opacity: 0;
  transition: opacity 250ms;
}

.speedups.is-visible .speedup {
  opacity: 1;
  transition: opacity 300ms calc(var(--frac) * var(--draw-ms) + 200ms);
}

/* Legend -------------------------------------------------------------------- */
.legend line {
  stroke-width: 4;
  stroke-linecap: round;
}

.legend-title {
  fill: var(--ink);
  font-size: 17px;
  font-weight: 700;
}

.legend-note {
  fill: var(--slate);
  font-size: 14px;
}

@media (prefers-reduced-motion: reduce) {
  .lock,
  .legend,
  .curve,
  .is-visible .curve,
  .dot,
  .is-current .dot,
  .speedup,
  .speedups.is-visible .speedup {
    transition: none;
  }
}
</style>
