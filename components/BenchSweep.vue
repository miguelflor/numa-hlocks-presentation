<script setup lang="ts">
import { computed } from 'vue'
import { compactCount, useSlideShown } from './chart'
import { SWEEP_ROWS, TOTAL_ACQS } from './lockResults'
import type { Placement } from './lockResults'
import { nodeHue } from './numaModel'

/**
 * Where the threads run, for every thread count of the lock comparison, in
 * both placements at once (place_threads in bench/*_bench*.c):
 *
 *   split       thread i goes to socket i % 2, on that socket's next free CPU
 *   one-socket  every thread on socket 0: its 16 cores first, then their SMT siblings
 *
 *   step k  thread count k from the CSV: CPUs fill up, runs that were skipped
 *           say why, and the bar of acquisitions splits into one piece per thread.
 *
 * The slide must declare `clicks: 6` (one less than the number of thread counts).
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

const CORES = 16
const SMT = 2
const CPUS_PER_SOCKET = CORES * SMT
const SOCKETS = [0, 1] as const

const COUNTS = [...new Set(SWEEP_ROWS.map(r => r.threads))].sort((a, b) => a - b)
const MAX_THREADS = COUNTS[COUNTS.length - 1]

const ROWS: readonly { placement: Placement, name: string, note: string }[] = [
  { placement: 'split', name: 'NUMA', note: 'split across both sockets' },
  { placement: 'one-socket', name: 'UMA', note: 'all on socket 0' },
]

const TOTAL = compactCount(TOTAL_ACQS)

const CAPTIONS: Readonly<Record<number, string>> = {
  1: `Every run does the same ${TOTAL} acquisitions, divided among its threads. One thread can’t be split.`,
  2: 'Split: the threads alternate between the sockets. One socket: they all stay on socket 0.',
  4: 'Each time the threads double, each thread’s share halves.',
  16: 'At 16 threads, one socket has a thread on every core.',
  32: 'At 32, the SMT siblings are full too: two threads per core.',
  [MAX_THREADS]: `${MAX_THREADS} threads only fit when split: they use every CPU of the machine.`,
}

/** Socket and CPU of each thread; threads that don't fit get none. */
function placeThreads(placement: Placement, n: number) {
  return Array.from({ length: n }, (_, i) =>
    placement === 'split'
      ? { thread: i, socket: i % 2, cpu: Math.floor(i / 2) }
      : { thread: i, socket: 0, cpu: i },
  ).filter(p => p.cpu < CPUS_PER_SOCKET)
}

function skipReason(placement: Placement, n: number): string {
  if (placement === 'split' && n < 2)
    return 'not run: splitting needs 2 threads'
  if (placement === 'one-socket' && n > CPUS_PER_SOCKET)
    return `not run: ${n} threads > ${CPUS_PER_SOCKET} CPUs on a socket`
  return 'not run'
}

// ---------------------------------------------------------------------------
// Geometry, in SVG user units
// ---------------------------------------------------------------------------

const VIEW_W = 920
const VIEW_H = 378
const HEADER_Y = 30

const SOCKET_X = [20, 480] as const
const SOCKET = { w: 420, h: 92 }
const INTERCONNECT_X = (SOCKET_X[0] + SOCKET.w + SOCKET_X[1]) / 2
const ROW_Y = [72, 202] as const
const ROW_LABEL_DY = -10

const CELL = 19
const CELL_GAP = 5
/** A slightly wider gap separates the cores from their SMT siblings. */
const SMT_GAP = 8
const GRID_W = CORES * CELL + (CORES - 1) * CELL_GAP
const GRID = { dx: (SOCKET.w - GRID_W) / 2, dy: 34 }

const cellX = (socket: number, cpu: number) => SOCKET_X[socket] + GRID.dx + (cpu % CORES) * (CELL + CELL_GAP)
const cellY = (row: number, cpu: number) => ROW_Y[row] + GRID.dy + Math.floor(cpu / CORES) * (CELL + SMT_GAP)

const BAR = { x: 20, y: 344, w: 880, h: 26 }
const BAR_LABEL_Y = BAR.y - 12
/** One piece of the bar per possible thread; only every (MAX/n)th one is shown, stretched. */
const PIECE_W = BAR.w / MAX_THREADS

const FILL_MS = 600

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const isShown = useSlideShown()
const index = computed(() => Math.max(0, Math.min(Math.trunc(props.step), COUNTS.length - 1)))
const threads = computed(() => COUNTS[index.value])
/** Nothing is placed until the slide is shown, so the first fill animates. */
const placed = computed(() => (isShown.value ? threads.value : 0))

const caption = computed(() => CAPTIONS[threads.value] ?? `${threads.value} threads, ${compactCount(TOTAL_ACQS / threads.value)} acquisitions each.`)

const rows = computed(() =>
  ROWS.map((row, r) => {
    const result = SWEEP_ROWS.find(s => s.placement === row.placement && s.threads === threads.value)
    const ok = result?.ok ?? false
    const busy = new Map(
      placeThreads(row.placement, placed.value).map(p => [`${p.socket}-${p.cpu}`, p.thread]),
    )
    return {
      ...row,
      r,
      ok,
      reason: ok ? '' : skipReason(row.placement, threads.value),
      cells: SOCKETS.flatMap(socket =>
        Array.from({ length: CPUS_PER_SOCKET }, (_, cpu) => {
          const thread = busy.get(`${socket}-${cpu}`)
          return {
            key: `${socket}-${cpu}`,
            socket,
            x: cellX(socket, cpu),
            y: cellY(r, cpu),
            busy: thread !== undefined,
            // Fill in thread order, so the placement can be followed.
            delay: thread === undefined ? 0 : (thread / Math.max(placed.value, 1)) * FILL_MS,
          }
        }),
      ),
    }
  }),
)

const perThread = computed(() => TOTAL_ACQS / threads.value)

const pieces = computed(() => {
  const every = MAX_THREADS / placed.value
  return Array.from({ length: MAX_THREADS }, (_, k) => {
    const shown = placed.value > 0 && k % every === 0
    return { k, x: BAR.x + k * PIECE_W, scale: shown ? every : 0 }
  })
})
</script>

<template>
  <div class="bench-sweep">
    <p :key="threads" class="caption">{{ caption }}</p>

    <svg
      class="stage"
      :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
      role="img"
      aria-label="Which CPUs the benchmark threads run on, split across both sockets or all on one, for each thread count"
    >
      <text :key="threads" class="header fade-in" :x="SOCKET_X[0]" :y="HEADER_Y">
        {{ threads }} {{ threads === 1 ? 'thread' : 'threads' }}
      </text>

      <g v-for="row in rows" :key="row.placement" class="row" :class="{ 'is-skipped': !row.ok }">
        <text class="row-label" :x="SOCKET_X[0]" :y="ROW_Y[row.r] + ROW_LABEL_DY">
          <tspan class="row-name">{{ row.name }}</tspan>
          <tspan dx="10">{{ row.note }}</tspan>
        </text>

        <g class="machine">
          <g v-for="socket in SOCKETS" :key="socket" :style="{ '--hue': nodeHue(socket) }">
            <rect class="socket" :x="SOCKET_X[socket]" :y="ROW_Y[row.r]" :width="SOCKET.w" :height="SOCKET.h" rx="14" />
            <text class="socket-title" :x="SOCKET_X[socket] + GRID.dx" :y="ROW_Y[row.r] + 22">socket {{ socket }}</text>
            <text class="socket-note" :x="SOCKET_X[socket] + SOCKET.w - GRID.dx" :y="ROW_Y[row.r] + 22" text-anchor="end">
              {{ CORES }} cores × {{ SMT }}
            </text>
          </g>
          <line class="interconnect" :x1="INTERCONNECT_X" :x2="INTERCONNECT_X" :y1="ROW_Y[row.r] + 8" :y2="ROW_Y[row.r] + SOCKET.h - 8" />

          <rect
            v-for="cell in row.cells"
            :key="cell.key"
            class="cell"
            :class="{ 'is-busy': cell.busy }"
            :style="{ '--hue': nodeHue(cell.socket), transitionDelay: `${cell.delay}ms` }"
            :x="cell.x"
            :y="cell.y"
            :width="CELL"
            :height="CELL"
            rx="4"
          />
        </g>

        <g class="stamp" :class="{ 'is-visible': !row.ok }" :transform="`translate(${VIEW_W / 2} ${ROW_Y[row.r] + SOCKET.h / 2})`">
          <rect x="-200" y="-19" width="400" height="38" rx="19" />
          <text y="6" text-anchor="middle">{{ row.reason }}</text>
        </g>
      </g>

      <!-- The acquisitions of one run, one piece per thread ---------------------->
      <text class="bar-label" :x="BAR.x" :y="BAR_LABEL_Y">
        {{ TOTAL }} acquisitions ÷ {{ threads }} {{ threads === 1 ? 'thread' : 'threads' }}
      </text>
      <text :key="threads" class="bar-value fade-in" :x="BAR.x + BAR.w" :y="BAR_LABEL_Y" text-anchor="end">
        = {{ perThread.toLocaleString('en-US') }} each
      </text>
      <rect class="bar-track" :x="BAR.x" :y="BAR.y" :width="BAR.w" :height="BAR.h" rx="6" />
      <rect
        v-for="piece in pieces"
        :key="piece.k"
        class="piece"
        :style="{ transform: `scaleX(${piece.scale})` }"
        :x="piece.x"
        :y="BAR.y"
        :width="PIECE_W"
        :height="BAR.h"
      />
    </svg>
  </div>
</template>

<style scoped>
.bench-sweep {
  --ink: #1e293b;
  --slate: #475569;
  --red: #d7263d;
  --fill-ms: 600ms;

  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
}

.caption {
  min-height: 2.9em;
  max-width: 900px;
  margin: 0;
  font-size: 1.1rem;
  line-height: 1.45;
  text-align: center;
  animation: fade-in 350ms ease-out both;
}

.stage {
  width: 100%;
  max-width: 920px;
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
}

.header {
  fill: var(--ink);
  font-size: 28px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.row-label {
  fill: var(--slate);
  font: 600 15px/1 'Fira Code', ui-monospace, monospace;
}

.row-name {
  fill: var(--ink);
  font-weight: 800;
}

/* Sockets ------------------------------------------------------------------- */
.machine {
  transition: opacity 400ms;
}

.row.is-skipped .machine {
  opacity: 0.3;
}

.socket {
  fill: hsl(var(--hue) 70% 55% / 0.06);
  stroke: hsl(var(--hue) 60% 55% / 0.4);
  stroke-width: 1.5;
}

.socket-title {
  fill: hsl(var(--hue) 55% 45%);
  font: 600 14px/1 'Fira Code', ui-monospace, monospace;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.socket-note {
  fill: var(--slate);
  font: 500 13px/1 'Fira Code', ui-monospace, monospace;
}

.interconnect {
  stroke: rgb(0 0 0 / 0.18);
  stroke-width: 2;
  stroke-dasharray: 6 5;
}

.cell {
  fill: white;
  stroke: hsl(var(--hue) 60% 55% / 0.4);
  stroke-width: 1.5;
  transition:
    fill 250ms,
    stroke 250ms;
}

.cell.is-busy {
  fill: hsl(var(--hue) 70% 55%);
  stroke: hsl(var(--hue) 60% 45%);
}

/* Emptying a CPU is immediate; only filling is staggered. */
.cell:not(.is-busy) {
  transition-delay: 0ms !important;
}

.stamp {
  opacity: 0;
  transition: opacity 300ms;
}

.stamp.is-visible {
  opacity: 1;
  transition-delay: 200ms;
}

.stamp rect {
  fill: white;
  stroke: var(--red);
  stroke-width: 2.5;
}

.stamp text {
  fill: var(--red);
  font-size: 17px;
  font-weight: 700;
}

/* Bar ----------------------------------------------------------------------- */
.bar-label {
  fill: var(--slate);
  font-size: 17px;
  font-weight: 600;
}

.bar-value {
  fill: var(--ink);
  font-size: 22px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.bar-track {
  fill: #e2e8f0;
}

.piece {
  fill: #64748b;
  stroke: white;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
  transform-box: fill-box;
  transform-origin: 0 50%;
  transition: transform var(--fill-ms) cubic-bezier(0.65, 0, 0.35, 1);
}

.fade-in {
  animation: fade-in 350ms ease-out both;
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .caption,
  .fade-in {
    animation: none;
  }

  .machine,
  .cell,
  .stamp,
  .piece {
    transition: none !important;
  }
}
</style>
