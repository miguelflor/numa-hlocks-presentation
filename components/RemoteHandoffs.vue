<script setup lang="ts">
import { computed } from 'vue'
import { linePath, useSlideShown } from './chart'
import { CLH, HCLH, SPEEDUPS, THREADS } from './lockResults'

/**
 * Share of lock handoffs that cross sockets, for CLH and HCLH, against thread
 * count (threads split across both sockets), with HCLH's speedup over CLH.
 *
 *   0  CLH draws itself.
 *   1  HCLH draws over it.
 *   2  from 16 threads on: remote handoffs keep falling for HCLH, but its
 *      speedup over CLH (shown under the chart) stays flat.
 *
 * The slide must declare `clicks: 2`.
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

/** In the order they are drawn. */
const LOCKS = [CLH, HCLH] as const

/** First thread-count index of the range where the speedup stops growing. */
const PLATEAU_FROM = THREADS.indexOf(16)

// ---------------------------------------------------------------------------
// Geometry, in SVG user units
// ---------------------------------------------------------------------------

const VIEW_W = 920
const VIEW_H = 400
const PLOT = { x: 64, y: 34, w: 620, h: 250 }
const PLOT_BOTTOM = PLOT.y + PLOT.h
const X_PAD = 36
const Y_TICKS = [0, 25, 50, 75, 100] as const
const LEGEND = { x: 720, y: 46, gap: 54 }
/** Row of HCLH speedups under the x axis. */
const SPEEDUP_ROW = { y: PLOT_BOTTOM + 96, h: 40 }

const xScale = (i: number) => PLOT.x + X_PAD + (i / (THREADS.length - 1)) * (PLOT.w - 2 * X_PAD)
const yScale = (pct: number) => PLOT_BOTTOM - (pct / 100) * PLOT.h
/** Halfway between the last thread count before the plateau and the first one in it. */
const PLATEAU_X = (xScale(PLATEAU_FROM - 1) + xScale(PLATEAU_FROM)) / 2
const PLOT_RIGHT = PLOT.x + PLOT.w

const points = LOCKS.map(lock => lock.remotePct.map((pct, i) => ({ x: xScale(i), y: yScale(pct) })))
const paths = points.map(linePath)

/** Offsets from a point to its value label's baseline. */
const LABEL_ABOVE = -16
const LABEL_BELOW = 28

/**
 * Value labels go on the outer side of each pair of points, so CLH and HCLH
 * labels never sit between the two lines, unless a label below would run
 * into the x axis.
 */
const labels = LOCKS.map((lock, l) => {
  const other = LOCKS[1 - l]
  return lock.remotePct.map((pct, i) => {
    const y = yScale(pct)
    const fitsBelow = y + LABEL_BELOW < PLOT_BOTTOM - 4
    const above = pct >= other.remotePct[i] || !fitsBelow
    return { x: xScale(i), y: y + (above ? LABEL_ABOVE : LABEL_BELOW), text: `${pct.toFixed(1)}%` }
  })
})

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const isShown = useSlideShown()

/** Number of locks on screen. Nothing is drawn while the slide is not shown. */
const shown = computed(() => (isShown.value ? Math.min(props.step + 1, LOCKS.length) : 0))

const isPlateauFocus = computed(() => isShown.value && props.step >= LOCKS.length)

const stateClass = (l: number) => ({
  'is-visible': l < shown.value,
  'is-current': l === shown.value - 1 || (isPlateauFocus.value && l < shown.value),
})

const frac = (i: number) => i / (THREADS.length - 1)
</script>

<template>
  <div class="remote-handoffs">
    <svg
      :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
      :class="{ 'is-plateau': isPlateauFocus }"
      role="img"
      aria-label="Share of remote lock handoffs for CLH and HCLH against the number of threads, with HCLH's speedup"
    >
      <!-- Plateau band, behind everything ----------------------------------->
      <rect
        class="plateau-band"
        :x="PLATEAU_X"
        :y="PLOT.y"
        :width="PLOT_RIGHT - PLATEAU_X"
        :height="SPEEDUP_ROW.y + SPEEDUP_ROW.h / 2 - PLOT.y + 8"
        rx="10"
      />

      <!-- Axes -------------------------------------------------------------->
      <g class="grid">
        <g v-for="v in Y_TICKS" :key="v">
          <line :x1="PLOT.x" :x2="PLOT_RIGHT" :y1="yScale(v)" :y2="yScale(v)" />
          <text class="tick" :x="PLOT.x - 10" :y="yScale(v)" text-anchor="end" dominant-baseline="middle">
            {{ v }}%
          </text>
        </g>
        <g v-for="(t, i) in THREADS" :key="t">
          <line class="thread-guide" :x1="xScale(i)" :x2="xScale(i)" :y1="PLOT.y" :y2="PLOT_BOTTOM" />
          <text class="tick" :x="xScale(i)" :y="PLOT_BOTTOM + 20" text-anchor="middle">{{ t }}</text>
        </g>
      </g>
      <line class="axis" :x1="PLOT.x" :x2="PLOT_RIGHT" :y1="PLOT_BOTTOM" :y2="PLOT_BOTTOM" />
      <line class="axis" :x1="PLOT.x" :x2="PLOT.x" :y1="PLOT.y" :y2="PLOT_BOTTOM" />
      <text class="axis-label" :x="PLOT.x + PLOT.w / 2" :y="PLOT_BOTTOM + 46" text-anchor="middle">
        threads (split across 2 sockets)
      </text>
      <text
        class="axis-label"
        :transform="`translate(18 ${PLOT.y + PLOT.h / 2}) rotate(-90)`"
        text-anchor="middle"
      >
        remote handoffs
      </text>

      <!-- Locks -------------------------------------------------------------->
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
          :style="{ '--frac': frac(i) }"
          :cx="p.x"
          :cy="p.y"
          r="7"
        />
        <text
          v-for="(label, i) in labels[l]"
          :key="`label-${THREADS[i]}`"
          class="value"
          :style="{ '--frac': frac(i) }"
          :x="label.x"
          :y="label.y"
          text-anchor="middle"
        >
          {{ label.text }}
        </text>
      </g>

      <!-- HCLH speedup over CLH, under the chart ----------------------------->
      <g class="speedups">
        <text
          class="speedup-title"
          :x="LEGEND.x"
          :y="SPEEDUP_ROW.y"
          dominant-baseline="middle"
        >
          HCLH speedup
        </text>
        <text
          v-for="(s, i) in SPEEDUPS"
          :key="THREADS[i]"
          class="speedup"
          :class="{ 'in-plateau': i >= PLATEAU_FROM }"
          :style="{ '--frac': frac(i) }"
          :x="xScale(i)"
          :y="SPEEDUP_ROW.y"
          text-anchor="middle"
          dominant-baseline="middle"
        >
          ×{{ s.toFixed(2) }}
        </text>
      </g>

      <!-- Fade what comes before the plateau (not the axis label) ----------->
      <rect
        class="pre-plateau-veil"
        :x="PLOT.x + 1"
        :y="PLOT.y - 28"
        :width="PLATEAU_X - PLOT.x - 1"
        :height="PLOT.h + 28 + 28"
      />
      <rect
        class="pre-plateau-veil"
        :x="PLOT.x + 1"
        :y="SPEEDUP_ROW.y - SPEEDUP_ROW.h / 2"
        :width="PLATEAU_X - PLOT.x - 1"
        :height="SPEEDUP_ROW.h"
      />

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
.remote-handoffs {
  --ink: #1e293b;
  --slate: #475569;
  --grid: #e2e8f0;
  --amber: #f59e0b;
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

/* Dots and values appear as the line reaches their thread count. */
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

.value {
  fill: var(--color);
  font-size: 15px;
  font-weight: 700;
  paint-order: stroke;
  stroke: white;
  stroke-width: 5px;
  stroke-linejoin: round;
  opacity: 0;
  transition: opacity 200ms;
}

.is-visible .value {
  opacity: 1;
}

.is-current .value {
  transition: opacity 300ms calc(var(--frac) * var(--draw-ms) + 150ms);
}

/* Plateau focus --------------------------------------------------------------- */
.plateau-band {
  fill: #fef3c7;
  opacity: 0;
  transition: opacity 400ms;
}

.pre-plateau-veil {
  fill: white;
  opacity: 0;
  pointer-events: none;
  transition: opacity 400ms;
}

.is-plateau .plateau-band {
  opacity: 1;
}

.is-plateau .pre-plateau-veil {
  opacity: 0.75;
}

.speedup-title,
.speedup {
  opacity: 0;
  transition: opacity 250ms;
}

.speedup-title {
  fill: var(--ink);
  font-size: 17px;
  font-weight: 700;
}

.speedup {
  fill: #2a78d6;
  font-size: 18px;
  font-weight: 700;
}

.speedup.in-plateau {
  font-size: 24px;
  font-weight: 800;
}

.is-plateau .speedup-title {
  opacity: 1;
  transition: opacity 300ms 300ms;
}

.is-plateau .speedup {
  opacity: 1;
  transition: opacity 300ms calc(400ms + var(--frac) * 900ms);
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
  .dot,
  .value,
  .plateau-band,
  .pre-plateau-veil,
  .speedup-title,
  .speedup {
    transition: none !important;
  }
}
</style>
