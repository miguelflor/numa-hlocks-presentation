<script setup lang="ts">
import { linePath, niceStep, useSlideShown } from './chart'
import { CLH_UMA, PTHREAD_NUMA, ccdsPerSocket } from './lockResults'
import type { ThroughputPoint } from './lockResults'

type LockName = 'clh' | 'pthread'

/**
 * Throughput of one lock against thread count, with the number of CCDs the
 * threads use under each count (on each socket, when they are split). CLH is shown with every thread on one
 * socket, pthread_mutex_t with the threads split across both.
 *
 * `lock="clh"`, `clicks: 2`:
 *   0  The curve draws itself.
 *   1  The thread counts that fit in one CCD are shaded.
 *   2  The counts that spill over several CCDs are shaded, and the drop
 *      between the two groups is marked.
 *
 * `lock="pthread"`, `clicks: 1`:
 *   0  The curve draws itself.
 *   1  The counts up to the lowest throughput are shaded.
 */
const props = withDefaults(defineProps<{ lock: LockName, step?: number }>(), { step: 0 })

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

type Point = ThroughputPoint & { ccds: number }

/** A run of thread counts (indexes into the points), shaded from click `step` on. */
interface Group {
  tone: 'amber' | 'red'
  first: number
  last: number
  step: number
}

/** A "÷ratio" label on the right edge of `groups[group]`. */
interface Drop {
  group: number
  ratio: number
  step: number
}

interface Lock {
  name: string
  note: string
  sockets: number
  color: string
  points: readonly ThroughputPoint[]
  describe: (points: readonly Point[]) => { groups: Group[], drop?: Drop }
}

const LOCKS: Record<LockName, Lock> = {
  clh: {
    name: 'CLH',
    note: 'all on 1 socket',
    sockets: 1,
    color: '#eb6834',
    points: CLH_UMA,
    // Counts that fit in one CCD, then those that spill over several.
    describe: (points) => {
      const fits = points.filter(p => p.ccds === 1).length - 1
      return {
        groups: [
          { tone: 'amber', first: 0, last: fits, step: 1 },
          { tone: 'red', first: fits + 1, last: points.length - 1, step: 2 },
        ],
        drop: { group: 0, ratio: points[fits].mops / points[fits + 1].mops, step: 2 },
      }
    },
  },
  pthread: {
    name: 'pthread_mutex_t',
    note: 'split on 2 sockets',
    sockets: 2,
    color: '#1baf7a',
    points: PTHREAD_NUMA,
    // From one thread down to the lowest throughput.
    describe: (points) => {
      const lowest = points.reduce((low, p, i) => (p.mops < points[low].mops ? i : low), 0)
      return {
        groups: [{ tone: 'red', first: 0, last: lowest, step: 1 }],
      }
    },
  },
}

const LOCK = LOCKS[props.lock]
const POINTS: Point[] = LOCK.points.map(p => ({ ...p, ccds: ccdsPerSocket(p.threads, LOCK.sockets) }))
const { groups: GROUPS, drop: DROP } = LOCK.describe(POINTS)

// ---------------------------------------------------------------------------
// Geometry, in SVG user units
// ---------------------------------------------------------------------------

const VIEW_W = 920
const PLOT = { x: 64, y: 16, w: 620, h: 300 }
const PLOT_BOTTOM = PLOT.y + PLOT.h
/** Space between the y axis and the first thread count (and after the last). */
const X_PAD = 36
const LEGEND = { x: 720, y: 28 }
/** Free space above the highest point, as a fraction of it; leaves room for the drop label. */
const HEADROOM = 1.2
const MAX_Y_TICKS = 5
const CCD_ROW_Y = PLOT_BOTTOM + 44
/** A second line under the CCD count says it is per socket. */
const PER_SOCKET_DY = 20
const AXIS_LABEL_Y = CCD_ROW_Y + (LOCK.sockets > 1 ? PER_SOCKET_DY : 0) + 34
const VIEW_H = AXIS_LABEL_Y + 14

/** Thread counts are powers of two, so they are evenly spaced (log scale). */
const xOf = (index: number) => PLOT.x + X_PAD + (index / (POINTS.length - 1)) * (PLOT.w - 2 * X_PAD)

const Y_TOP = Math.max(...POINTS.map(p => p.mops)) * HEADROOM
const Y_STEP = niceStep(Y_TOP, MAX_Y_TICKS)
const Y_MAX = Math.ceil(Y_TOP / Y_STEP) * Y_STEP
const Y_TICKS = Array.from({ length: Math.round(Y_MAX / Y_STEP) + 1 }, (_, i) => +(i * Y_STEP).toFixed(1))
const yOf = (mops: number) => PLOT_BOTTOM - (mops / Y_MAX) * PLOT.h

const points = POINTS.map((p, i) => ({ ...p, x: xOf(i), y: yOf(p.mops) }))
const path = linePath(points)
/** Where each dot sits along the drawn line, so it pops in as the line reaches it. */
const fracs = points.map(p => (p.x - points[0].x) / (points.at(-1)!.x - points[0].x || 1))

/** A group spans from halfway to its neighbours, or to the edge of the plot. */
const midway = (index: number) => (xOf(index) + xOf(index + 1)) / 2
const BANDS = GROUPS.map(group => {
  const x1 = group.first === 0 ? PLOT.x : midway(group.first - 1)
  const x2 = group.last === POINTS.length - 1 ? PLOT.x + PLOT.w : midway(group.last)
  return { ...group, x1, x2 }
})

/** Counts outside every group are labelled with the first click. */
const labels = points.map((p, i) => {
  const group = GROUPS.find(g => g.first <= i && i <= g.last)
  return { ...p, tone: group?.tone ?? 'plain', step: group?.step ?? 1 }
})

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const isShown = useSlideShown()

const reached = (step: number) => isShown.value && props.step >= step
const ccdLabel = (ccds: number) => `${ccds} CCD${ccds === 1 ? '' : 's'}`
</script>

<template>
  <div class="ccd-throughput">
    <svg
      :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
      role="img"
      :aria-label="`${LOCK.name} throughput against the number of threads (${LOCK.note}), with the number of CCDs the threads occupy`"
    >
      <!-- Shaded groups ------------------------------------------------------>
      <rect
        v-for="band in BANDS"
        :key="band.first"
        class="band"
        :class="[band.tone, { on: reached(band.step) }]"
        :x="band.x1"
        :y="PLOT.y"
        :width="band.x2 - band.x1"
        :height="PLOT.h"
      />

      <!-- Axes -------------------------------------------------------------->
      <g class="grid">
        <g v-for="v in Y_TICKS" :key="v">
          <line :x1="PLOT.x" :x2="PLOT.x + PLOT.w" :y1="yOf(v)" :y2="yOf(v)" />
          <text class="tick" :x="PLOT.x - 10" :y="yOf(v)" text-anchor="end" dominant-baseline="middle">
            {{ v }}
          </text>
        </g>
        <g v-for="p in points" :key="p.threads">
          <line class="thread-guide" :x1="p.x" :x2="p.x" :y1="PLOT.y" :y2="PLOT_BOTTOM" />
          <text class="tick" :x="p.x" :y="PLOT_BOTTOM + 22" text-anchor="middle">{{ p.threads }}</text>
        </g>
      </g>
      <line class="axis" :x1="PLOT.x" :x2="PLOT.x + PLOT.w" :y1="PLOT_BOTTOM" :y2="PLOT_BOTTOM" />
      <line class="axis" :x1="PLOT.x" :x2="PLOT.x" :y1="PLOT.y" :y2="PLOT_BOTTOM" />
      <text class="axis-label" :x="PLOT.x + PLOT.w / 2" :y="AXIS_LABEL_Y" text-anchor="middle">
        threads
      </text>
      <text
        class="axis-label"
        :transform="`translate(18 ${PLOT.y + PLOT.h / 2}) rotate(-90)`"
        text-anchor="middle"
      >
        Mops/s
      </text>

      <!-- CCDs used, under each thread count --------------------------------->
      <text
        v-for="p in labels"
        :key="`ccd-${p.threads}`"
        class="ccd-label"
        :class="[p.tone, { on: reached(p.step) }]"
        :x="p.x"
        :y="CCD_ROW_Y"
        text-anchor="middle"
      >
        {{ ccdLabel(p.ccds) }}
        <tspan v-if="LOCK.sockets > 1" class="per-socket" :x="p.x" :dy="PER_SOCKET_DY">per socket</tspan>
      </text>

      <!-- Curve -------------------------------------------------------------->
      <g class="curve-group" :class="{ 'is-visible': isShown }" :style="{ '--color': LOCK.color }">
        <path class="curve" :d="path" pathLength="1" />
        <circle
          v-for="(p, i) in points"
          :key="p.threads"
          class="dot"
          :style="{ '--frac': fracs[i] }"
          :cx="p.x"
          :cy="p.y"
          r="7"
        />
      </g>

      <!-- Drop, on the right edge of a group --------------------------------->
      <text
        v-if="DROP"
        class="drop"
        :class="{ on: reached(DROP.step) }"
        :x="BANDS[DROP.group].x2"
        :y="PLOT.y + 24"
        text-anchor="middle"
      >
        ÷{{ DROP.ratio.toFixed(1) }}
      </text>

      <!-- Legend ------------------------------------------------------------->
      <g class="legend" :class="{ 'is-visible': isShown }" :transform="`translate(${LEGEND.x} ${LEGEND.y})`">
        <line x1="0" x2="26" y1="0" y2="0" :style="{ stroke: LOCK.color }" />
        <text class="legend-title" x="36" y="0" dominant-baseline="middle">{{ LOCK.name }}</text>
        <text class="legend-note" x="36" y="20" dominant-baseline="middle">{{ LOCK.note }}</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.ccd-throughput {
  --ink: #1e293b;
  --slate: #475569;
  --grid: #e2e8f0;
  --draw-ms: 1400ms;
  /* Highlights: amber for the good side, red for the bad one. */
  --amber-text: #b45309;
  --amber-fill: #fef3c7;
  --red: #dc2626;
  --red-fill: #fee2e2;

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
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}

.axis-label {
  fill: var(--ink);
  font-size: 15px;
  font-weight: 600;
}

/* Groups -------------------------------------------------------------------- */
.band {
  opacity: 0;
  transition: opacity 400ms;
}

.band.on {
  opacity: 1;
}

.band.amber {
  fill: var(--amber-fill);
}

.band.red {
  fill: var(--red-fill);
}

.ccd-label,
.drop {
  font-weight: 800;
  opacity: 0;
  transition: opacity 400ms;
}

.ccd-label {
  font-size: 16px;
}

.ccd-label .per-socket {
  font-size: 13px;
  font-weight: 600;
}

.ccd-label.plain {
  fill: var(--slate);
}

.ccd-label.amber {
  fill: var(--amber-text);
}

.ccd-label.red {
  fill: var(--red);
}

.drop {
  fill: var(--red);
  font-size: 22px;
  paint-order: stroke;
  stroke: white;
  stroke-width: 6px;
  stroke-linejoin: round;
}

.ccd-label.on,
.drop.on {
  opacity: 1;
}

/* Curve --------------------------------------------------------------------- */
.curve {
  fill: none;
  stroke: var(--color);
  stroke-width: 5;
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
  transition: transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1) calc(var(--frac) * var(--draw-ms));
}

/* Legend -------------------------------------------------------------------- */
.legend {
  opacity: 0;
  transition: opacity 400ms;
}

.legend.is-visible {
  opacity: 1;
}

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
  .band,
  .ccd-label,
  .drop,
  .legend,
  .curve,
  .is-visible .curve,
  .dot,
  .is-visible .dot {
    transition: none !important;
  }
}
</style>
