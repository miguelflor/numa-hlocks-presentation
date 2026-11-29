<script setup lang="ts">
import { computed, useId } from 'vue'
import { linePath, niceStep, useSlideShown } from './chart'
import { CLH_NUMA, CLH_UMA } from './lockResults'

/**
 * CLH throughput against thread count with every thread on one socket (UMA)
 * and with threads split across both sockets (NUMA). `clicks: 1`:
 *   0  UMA CLH draws itself.
 *   1  NUMA CLH draws under it; a row along the top shows how many times
 *      slower NUMA is at each thread count both were run with.
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

/** In the order they are drawn. */
const SERIES = [
  { name: 'UMA CLH', note: 'all on 1 socket', color: '#64748b', points: CLH_UMA },
  { name: 'NUMA CLH', note: 'split on 2 sockets', color: '#eb6834', points: CLH_NUMA },
] as const

/** Every thread count either placement was run with, in order. */
const THREADS = [...new Set(SERIES.flatMap(s => s.points.map(p => p.threads)))].sort((a, b) => a - b)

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
/** Free space above the highest point, as a fraction of it; leaves room for the slowdown row. */
const HEADROOM = 1.25
const MAX_Y_TICKS = 5
/** Slowdowns sit in a row along the top, clear of both curves. */
const SLOWDOWN_Y = PLOT.y + 22

/** Thread counts are powers of two, so they are evenly spaced (log scale). */
const xOf = (threads: number) =>
  PLOT.x + X_PAD + (THREADS.indexOf(threads) / (THREADS.length - 1)) * (PLOT.w - 2 * X_PAD)

/** Fixed for both steps, so the UMA curve does not move when NUMA arrives. */
const Y_TOP = Math.max(...SERIES.flatMap(s => s.points.map(p => p.mops))) * HEADROOM
const Y_STEP = niceStep(Y_TOP, MAX_Y_TICKS)
const Y_MAX = Math.ceil(Y_TOP / Y_STEP) * Y_STEP
const Y_TICKS = Array.from({ length: Math.round(Y_MAX / Y_STEP) + 1 }, (_, i) => +(i * Y_STEP).toFixed(1))
const yOf = (mops: number) => PLOT_BOTTOM - (mops / Y_MAX) * PLOT.h

const curves = SERIES.map(series => {
  const points = series.points.map(p => ({ x: xOf(p.threads), y: yOf(p.mops) }))
  // Where each dot sits along the drawn line, so it pops in as the line reaches it.
  const fracs = points.map(p => (p.x - points[0].x) / (points.at(-1)!.x - points[0].x || 1))
  return { ...series, points, fracs, path: linePath(points) }
})

/** How many times slower NUMA is, at each thread count both placements were run with. */
const SLOWDOWNS = CLH_NUMA.flatMap((numa, i) => {
  const uma = CLH_UMA.find(p => p.threads === numa.threads)
  if (!uma)
    return []
  return [{ threads: numa.threads, ratio: uma.mops / numa.mops, x: curves[1].points[i].x, frac: curves[1].fracs[i] }]
})

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const isShown = useSlideShown()

/** Number of curves on screen; nothing is drawn while the slide is not shown. */
const shown = computed(() => (isShown.value ? Math.min(props.step + 1, SERIES.length) : 0))

const stateClass = (i: number) => ({
  'is-visible': i < shown.value,
  'is-current': i === shown.value - 1,
})

const showSlowdowns = computed(() => shown.value === SERIES.length)

const clipId = `placement-plot-${useId()}`
</script>

<template>
  <div class="placement-comparison">
    <svg
      :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
      role="img"
      aria-label="CLH throughput against the number of threads, on one socket and split across two sockets"
    >
      <defs>
        <clipPath :id="clipId">
          <rect :x="PLOT.x" :y="PLOT.y - 10" :width="PLOT.w" :height="PLOT.h + 20" />
        </clipPath>
      </defs>

      <!-- Axes -------------------------------------------------------------->
      <g class="grid">
        <g v-for="v in Y_TICKS" :key="v">
          <line :x1="PLOT.x" :x2="PLOT.x + PLOT.w" :y1="yOf(v)" :y2="yOf(v)" />
          <text class="tick" :x="PLOT.x - 10" :y="yOf(v)" text-anchor="end" dominant-baseline="middle">
            {{ v }}
          </text>
        </g>
        <g v-for="t in THREADS" :key="t">
          <line class="thread-guide" :x1="xOf(t)" :x2="xOf(t)" :y1="PLOT.y" :y2="PLOT_BOTTOM" />
          <text class="tick" :x="xOf(t)" :y="PLOT_BOTTOM + 20" text-anchor="middle">{{ t }}</text>
        </g>
      </g>
      <line class="axis" :x1="PLOT.x" :x2="PLOT.x + PLOT.w" :y1="PLOT_BOTTOM" :y2="PLOT_BOTTOM" />
      <line class="axis" :x1="PLOT.x" :x2="PLOT.x" :y1="PLOT.y" :y2="PLOT_BOTTOM" />
      <text class="axis-label" :x="PLOT.x + PLOT.w / 2" :y="PLOT_BOTTOM + 46" text-anchor="middle">
        threads
      </text>
      <text
        class="axis-label"
        :transform="`translate(18 ${PLOT.y + PLOT.h / 2}) rotate(-90)`"
        text-anchor="middle"
      >
        Mops/s
      </text>

      <!-- Curves ------------------------------------------------------------->
      <g :clip-path="`url(#${clipId})`">
        <g
          v-for="(curve, c) in curves"
          :key="curve.name"
          class="curve-group"
          :class="stateClass(c)"
          :style="{ '--color': curve.color }"
        >
          <path class="curve" :d="curve.path" pathLength="1" />
          <circle
            v-for="(p, i) in curve.points"
            :key="i"
            class="dot"
            :style="{ '--frac': curve.fracs[i] }"
            :cx="p.x"
            :cy="p.y"
            r="7"
          />
        </g>
      </g>

      <!-- NUMA slowdown against UMA ----------------------------------------->
      <g class="slowdowns" :class="{ 'is-visible': showSlowdowns }">
        <text
          v-for="s in SLOWDOWNS"
          :key="s.threads"
          class="slowdown"
          :style="{ '--frac': s.frac }"
          :x="s.x"
          :y="SLOWDOWN_Y"
          text-anchor="middle"
        >
          ÷{{ s.ratio.toFixed(1) }}
        </text>
      </g>

      <!-- Legend ------------------------------------------------------------->
      <g
        v-for="(curve, c) in curves"
        :key="`legend-${curve.name}`"
        class="legend"
        :class="stateClass(c)"
        :transform="`translate(${LEGEND.x} ${LEGEND.y + c * LEGEND.gap})`"
      >
        <line x1="0" x2="26" y1="0" y2="0" :style="{ stroke: curve.color }" />
        <text class="legend-title" x="36" y="0" dominant-baseline="middle">{{ curve.name }}</text>
        <text class="legend-note" x="36" y="20" dominant-baseline="middle">{{ curve.note }}</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.placement-comparison {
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

/* Curves -------------------------------------------------------------------- */
/* Hidden by default; the older curve stays visible but fades back a little. */
.curve-group,
.legend {
  opacity: 0;
  transition: opacity 400ms;
}

.curve-group.is-visible {
  opacity: 0.6;
}

.legend.is-visible {
  opacity: 0.7;
}

.curve-group.is-current,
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

/* Slowdowns ----------------------------------------------------------------- */
.slowdown {
  fill: #eb6834;
  font-size: 16px;
  font-weight: 800;
  paint-order: stroke;
  stroke: white;
  stroke-width: 5px;
  stroke-linejoin: round;
  opacity: 0;
  transition: opacity 250ms;
}

.slowdowns.is-visible .slowdown {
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
  .curve-group,
  .legend,
  .curve,
  .is-visible .curve,
  .dot,
  .is-current .dot,
  .slowdown,
  .slowdowns.is-visible .slowdown {
    transition: none !important;
  }
}
</style>
