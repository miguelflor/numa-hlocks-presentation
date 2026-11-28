<script setup lang="ts">
import { computed, useId } from 'vue'
import { linePath, niceStep, useSlideShown, useTweened } from './chart'
import { CLH, HCLH, PTHREAD, SPEEDUPS as speedups, THREADS } from './lockResults'

/**
 * Throughput against thread count for CLH, HCLH (best combining delay per
 * thread count) and pthread_mutex_t, threads split across both sockets.
 *
 * Default, `clicks: 3` (the number of locks):
 *   0  CLH draws itself.
 *   1  HCLH draws over it; its speedup over CLH is shown at each thread count.
 *   2  pthread_mutex_t draws and the y axis rescales to fit it (real scale).
 *   3  the y axis morphs to a log scale, so CLH and HCLH can be told apart.
 *
 * With `focus-early-growth`, `clicks: 1`: the chart starts as the default one
 * ends (log scale, every lock drawn), and
 *   1  highlights 2 to 8 threads, where the queue locks speed up while
 *      pthread_mutex_t slows down, with the change of each lock.
 */
const props = withDefaults(defineProps<{ step?: number, focusEarlyGrowth?: boolean }>(), {
  step: 0,
  focusEarlyGrowth: false,
})

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

/** In the order they are drawn. */
const LOCKS = [CLH, HCLH, PTHREAD] as const

/** Thread-count indices of the early-growth range (2 to 8 threads). */
const EARLY = { from: THREADS.indexOf(2), to: THREADS.indexOf(8) }

/** How each lock changes over the early range, e.g. "↑ ×2.5" or "↓ ÷11". */
const EARLY_CHANGES = LOCKS.map((lock) => {
  const ratio = lock.mops[EARLY.to] / lock.mops[EARLY.from]
  return {
    name: lock.name,
    color: lock.color,
    text: ratio >= 1 ? `↑ ×${ratio.toFixed(1)}` : `↓ ÷${(1 / ratio).toFixed(0)}`,
  }
})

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
/** Log scale for the last step: covers every result with some margin. */
const LOG_MIN = 0.5
const LOG_MAX = 100
const LOG_TICKS = [0.5, 1, 2, 5, 10, 20, 50, 100] as const

const RESCALE_MS = 800

/** Thread counts are powers of two, so they are evenly spaced (log scale). */
const xScale = (i: number) => PLOT.x + X_PAD + (i / (THREADS.length - 1)) * (PLOT.w - 2 * X_PAD)
/** Halfway between the last early thread count and the next one. */
const EARLY_END_X = (xScale(EARLY.to) + xScale(EARLY.to + 1)) / 2

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const isShown = useSlideShown()

/**
 * Number of locks on screen. Nothing is drawn while the slide is not shown,
 * except in focus mode, which starts fully drawn so it continues the previous
 * slide instead of replaying it.
 */
const shown = computed(() => {
  if (props.focusEarlyGrowth)
    return LOCKS.length
  return isShown.value ? Math.min(props.step + 1, LOCKS.length) : 0
})

/** One click after the last lock (or always, in focus mode): log scale. */
const isLog = computed(() => props.focusEarlyGrowth || (isShown.value && props.step >= LOCKS.length))

/** Focus mode, first click: highlight the early range. */
const isEarlyFocus = computed(() => props.focusEarlyGrowth && isShown.value && props.step >= 1)

/** The y axis fits the visible locks, or the first one before anything is drawn. */
const targetYMax = computed(() => {
  const visible = LOCKS.slice(0, Math.max(shown.value, 1))
  const top = Math.max(...visible.flatMap(lock => lock.mops)) * HEADROOM
  const step = niceStep(top, MAX_Y_TICKS)
  return Math.ceil(top / step) * step
})

const yMax = useTweened(targetYMax, RESCALE_MS)
/** 0 is the linear scale, 1 the log scale; in between, positions are blended. */
const logMix = useTweened(computed(() => (isLog.value ? 1 : 0)), RESCALE_MS)

const linearY = (mops: number) => PLOT_BOTTOM - (mops / yMax.value) * PLOT.h
const logY = (mops: number) =>
  PLOT_BOTTOM - (Math.log(Math.max(mops, LOG_MIN) / LOG_MIN) / Math.log(LOG_MAX / LOG_MIN)) * PLOT.h
const yScale = (mops: number) => linearY(mops) + (logY(mops) - linearY(mops)) * logMix.value

/** Follows the animated limit, so there are never more than a few ticks. */
const linearTicks = computed(() => {
  const step = niceStep(yMax.value, MAX_Y_TICKS)
  const count = Math.floor(yMax.value / step + 1e-9) + 1
  return Array.from({ length: count }, (_, i) => +(i * step).toFixed(1))
})

/** Both tick sets cross-fade while the scale morphs. */
const tickSets = computed(() => [
  { key: 'linear', values: linearTicks.value, opacity: 1 - logMix.value },
  { key: 'log', values: LOG_TICKS, opacity: logMix.value },
])

const points = computed(() =>
  LOCKS.map(lock => lock.mops.map((m, i) => ({ x: xScale(i), y: yScale(m) }))),
)
const paths = computed(() => points.value.map(linePath))

const stateClass = (i: number) => ({
  'is-visible': i < shown.value,
  // On the log scale every lock is shown at full strength.
  'is-current': i === shown.value - 1 || (isLog.value && i < shown.value),
})

/** Speedup labels belong to the HCLH step only. */
const showSpeedups = computed(() => shown.value === LOCKS.indexOf(HCLH) + 1 && !isLog.value)

const EARLY_CHANGES_POS = { x: EARLY_END_X + 40, y: PLOT.y + 40, gap: 34 }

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
        <g v-for="set in tickSets" :key="set.key" :opacity="set.opacity">
          <g v-for="v in set.values" :key="v">
            <line :x1="PLOT.x" :x2="PLOT.x + PLOT.w" :y1="yScale(v)" :y2="yScale(v)" />
            <text class="tick" :x="PLOT.x - 10" :y="yScale(v)" text-anchor="end" dominant-baseline="middle">
              {{ v }}
            </text>
          </g>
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
        Mops/s{{ isLog ? ' (log scale)' : '' }}
      </text>

      <!-- Early-growth band, behind the locks -------------------------------->
      <rect
        class="early-band"
        :class="{ 'is-visible': isEarlyFocus }"
        :x="PLOT.x + 1"
        :y="PLOT.y"
        :width="EARLY_END_X - PLOT.x - 1"
        :height="PLOT.h"
      />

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

      <!-- Early growth: fade the rest and show each lock's change ------------>
      <g class="early-focus" :class="{ 'is-visible': isEarlyFocus }">
        <rect
          class="early-veil"
          :x="EARLY_END_X"
          :y="PLOT.y - 10"
          :width="PLOT.x + PLOT.w - EARLY_END_X"
          :height="PLOT.h + 10"
        />
        <text class="early-title" :x="EARLY_CHANGES_POS.x" :y="EARLY_CHANGES_POS.y">
          from 2 to 8 threads
        </text>
        <text
          v-for="(change, l) in EARLY_CHANGES"
          :key="change.name"
          class="early-change"
          :style="{ '--order': l }"
          :x="EARLY_CHANGES_POS.x"
          :y="EARLY_CHANGES_POS.y + (l + 1) * EARLY_CHANGES_POS.gap"
        >
          <tspan :style="{ fill: change.color }">{{ change.text }}</tspan>
          <tspan class="early-name" dx="10">{{ change.name }}</tspan>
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

/* Early growth (focus mode) --------------------------------------------------- */
.early-band {
  fill: #fef3c7;
  opacity: 0;
  transition: opacity 400ms;
}

.early-band.is-visible {
  opacity: 1;
}

.early-veil {
  fill: white;
  opacity: 0;
  transition: opacity 400ms;
}

.early-focus.is-visible .early-veil {
  opacity: 0.8;
}

.early-title,
.early-change {
  opacity: 0;
  transition: opacity 250ms;
}

.early-focus.is-visible .early-title {
  opacity: 1;
  transition: opacity 300ms 300ms;
}

.early-focus.is-visible .early-change {
  opacity: 1;
  transition: opacity 300ms calc(500ms + var(--order) * 250ms);
}

.early-title {
  fill: var(--slate);
  font-size: 16px;
  font-weight: 600;
}

.early-change {
  font-size: 24px;
  font-weight: 800;
}

.early-name {
  fill: var(--ink);
  font-size: 18px;
  font-weight: 600;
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
  .speedups.is-visible .speedup,
  .early-band,
  .early-veil,
  .early-title,
  .early-change {
    transition: none !important;
  }
}
</style>
