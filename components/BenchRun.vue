<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { compactCount, useSlideShown } from './chart'
import { TOTAL_ACQS } from './lockResults'
import { PANEL_W, PANEL_X, STAGE_W, nodeHue } from './numaModel'

/**
 * One run of the lock benchmark (bench/*_bench*.c), with 4 threads split
 * across the two sockets.
 *
 *   0  the machine: two sockets, each a NUMA node with 32 CPUs and its memory
 *   1  main pins itself to socket 0 and creates the lock there
 *   2  main starts the threads, pins each to a CPU (alternating sockets) and
 *      moves down to its clock
 *   3  each thread gets an equal share of the acquisitions; all wait at the barrier
 *   4  main reaches the barrier: the clock starts and the threads loop
 *      (lock, counter++, unlock); the lock passes from thread to thread
 *   5  each handoff is coloured local or remote, and counted
 *   6  every thread is done: the clock stops and the counter is checked
 *   7  throughput and remote share, from what was measured
 *
 * The handoffs in steps 4-5 are illustrative and advance on a timer while the
 * slide is shown; everything else is a pure function of `step`. The slide must
 * declare `clicks: 7` (one less than the number of captions).
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

const LOCK_MADE = 1
const SPAWNED = 2
const AT_BARRIER = 3
const GO = 4
const COUNTED = 5
const DONE = 6
const RESULT = 7

/** Repeats per row, `DEFAULT_REPEATS` in the benchmarks. */
const RUNS_PER_ROW = 10
const CPUS_PER_SOCKET = 32

type NodeId = 0 | 1

/** Threads alternate sockets, and take the next free CPU of theirs (place_threads). */
const WORKERS = Array.from({ length: 4 }, (_, i) => ({
  label: `T${i + 1}`,
  node: (i % 2) as NodeId,
  cpu: Math.floor(i / 2),
}))
const PER_THREAD = TOTAL_ACQS / WORKERS.length

const TOTAL = compactCount(TOTAL_ACQS)

const CAPTIONS = [
  `The machine: two sockets, each a NUMA node with ${CPUS_PER_SOCKET} CPUs and its own memory.`,
  'main pins itself to socket 0 and creates the lock, so the lock lives in socket 0’s memory.',
  `main starts the threads and pins each one to its own CPU. Here, ${WORKERS.length} threads alternate between the sockets.`,
  `The ${TOTAL} acquisitions are split evenly: ${compactCount(PER_THREAD)} each. The threads wait at a barrier for main.`,
  'main reaches the barrier and the clock starts. Each thread loops: lock, counter++, unlock. No other work, so the lock is always contended.',
  'Every handoff is counted: local if the previous owner ran on the same node, remote if not.',
  `Once every thread is done, the clock stops. The counter must be exactly ${TOTAL}, or two threads were in the critical section at once.`,
  `Throughput = ${TOTAL} ÷ time. Each run is repeated ${RUNS_PER_ROW} times, and the charts show the average.`,
] as const

/**
 * Who gets the lock next, as indices into WORKERS: T1, T3, T4, T2, then T1
 * again. Half of these handoffs stay on a node, half cross the interconnect.
 */
const HOLD_ORDER = [0, 2, 3, 1] as const
const TICK_MS = 1200

// ---------------------------------------------------------------------------
// Geometry, in SVG user units
// ---------------------------------------------------------------------------

const VIEW_W = STAGE_W
const VIEW_H = 344
const PANEL_H = 214
const TITLE_Y = 28
const INTERCONNECT_X = (PANEL_X[0] + PANEL_W + PANEL_X[1]) / 2

/** A few of each socket's CPUs, then an ellipsis, then its last one. */
const CPU = 64
const CPU_Y = 50
const CPU_CY = CPU_Y + CPU / 2
const CPU_DX = [22, 106, 190, 294] as const
const ELLIPSIS_DX = 274
const R = 24
const HALO_R = R + 9

const SHARE_Y = CPU_Y + CPU + 20
const SHARE = { w: 72, h: 26 }
const MEMORY = { dx: 22, y: 162, w: PANEL_W - 44, h: 36 }
const LOCK_CHIP = { w: 88, h: 28 }

const cpuX = (node: NodeId, cpu: number) => PANEL_X[node] + CPU_DX[cpu] + CPU / 2

const CARD_Y = 234
const CARD_H = 106
const CARDS = {
  clock: { x: 20, w: 290 },
  counter: { x: 330, w: 250 },
  handoffs: { x: 600, w: 300 },
} as const
/** Baselines inside a card. */
const CARD_TITLE_DY = 26
const CARD_VALUE_DY = 66
const CARD_SUB_DY = 92
const MAIN_AT_CPU = { x: cpuX(0, 0), y: CPU_CY }
const MAIN_AT_CLOCK = { x: CARDS.clock.x + 40, y: CARD_Y + 64 }
const STOPWATCH = { x: CARDS.clock.x + 96, y: CARD_Y + 64, r: 18 }
const CARD_TEXT_X = { clock: STOPWATCH.x + 30, counter: CARDS.counter.x + 20, handoffs: CARDS.handoffs.x + 20 }

/** Handoff arcs start and end on top of the thread circles. */
const ARC_Y = CPU_CY - R - 3
const ARC_MAX_RISE = 20

const BARRIER = { x: PANEL_X[0] + 12, w: PANEL_X[1] + PANEL_W - PANEL_X[0] - 24, y: CPU_Y - 7, h: CPU + 14 }
const BARRIER_PILL = { w: 114, h: 34 }

const GREEN = '#1f9d55'
const RED = '#d7263d'

interface Point {
  x: number
  y: number
}

/** A quadratic arc from one thread to another, with an arrowhead at the end. */
function arc(from: Point, to: Point) {
  const rise = Math.min(ARC_MAX_RISE, 12 + Math.abs(to.x - from.x) * 0.03)
  const control = { x: (from.x + to.x) / 2, y: ARC_Y - 2 * rise }
  const end = { x: to.x, y: ARC_Y }
  const angle = (Math.atan2(end.y - control.y, end.x - control.x) * 180) / Math.PI
  return {
    d: `M ${from.x} ${ARC_Y} Q ${control.x} ${control.y} ${end.x} ${end.y}`,
    head: `translate(${end.x} ${end.y}) rotate(${angle})`,
  }
}

const workerAt = (i: number): Point => ({ x: cpuX(WORKERS[i].node, WORKERS[i].cpu), y: CPU_CY })

/** HANDOFFS[k] passes the lock to HOLD_ORDER[k] from the thread before it. */
const HANDOFFS = HOLD_ORDER.map((to, k) => {
  const from = HOLD_ORDER[(k + HOLD_ORDER.length - 1) % HOLD_ORDER.length]
  return { from, to, local: WORKERS[from].node === WORKERS[to].node, ...arc(workerAt(from), workerAt(to)) }
})
const LOCALS_PER_LAP = HANDOFFS.filter(h => h.local).length

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const step = computed(() => Math.max(0, Math.min(Math.trunc(props.step), CAPTIONS.length - 1)))
const caption = computed(() => CAPTIONS[step.value])
const isShown = useSlideShown()

/** Handoffs so far in the illustrative loop. */
const tick = ref(0)
const isLooping = computed(() => step.value >= GO && step.value < DONE)
let timer: ReturnType<typeof setInterval> | undefined

watch(
  () => isLooping.value && isShown.value,
  (running) => {
    clearInterval(timer)
    if (running)
      timer = setInterval(() => tick.value++, TICK_MS)
  },
  { immediate: true },
)
watch(step, (now) => {
  if (now < GO)
    tick.value = 0
})
onBeforeUnmount(() => clearInterval(timer))

const holder = computed(() => (isLooping.value ? HOLD_ORDER[tick.value % HOLD_ORDER.length] : null))
const handoff = computed(() =>
  isLooping.value && tick.value > 0 ? HANDOFFS[tick.value % HANDOFFS.length] : null,
)

/** Local and remote handoffs among ticks 1..tick (tick k uses HANDOFFS[k mod length]). */
const tally = computed(() => {
  const laps = Math.floor(tick.value / HANDOFFS.length)
  const rest = HANDOFFS.slice(1, (tick.value % HANDOFFS.length) + 1)
  const local = laps * LOCALS_PER_LAP + rest.filter(h => h.local).length
  return { local, remote: tick.value - local }
})

const workers = computed(() =>
  WORKERS.map((w, i) => {
    const visible = step.value >= SPAWNED
    const at = visible ? workerAt(i) : MAIN_AT_CPU
    return {
      ...w,
      visible,
      hue: nodeHue(w.node),
      transform: `translate(${at.x}px, ${at.y}px)`,
      delay: visible ? `${i * 150}ms` : '0ms',
      holding: holder.value === i,
      done: step.value >= DONE,
    }
  }),
)

const mainAt = computed(() => (step.value >= SPAWNED ? MAIN_AT_CLOCK : MAIN_AT_CPU))

/** CPUs with something pinned to them: main's at step 1, the workers' after. */
const isBusy = (node: NodeId, cpu: number) =>
  step.value >= SPAWNED
    ? WORKERS.some(w => w.node === node && w.cpu === cpu)
    : step.value >= LOCK_MADE && node === 0 && cpu === 0

const barrierLabel = computed(() => `barrier ${step.value >= GO ? WORKERS.length + 1 : WORKERS.length}/${WORKERS.length + 1}`)

const clock = computed(() => {
  if (step.value >= RESULT)
    return { mode: 'result', value: `${TOTAL} ÷ t`, sub: 'throughput, Mops/s' }
  if (step.value >= DONE)
    return { mode: 'stopped', value: 't', sub: 'all threads joined' }
  if (step.value >= GO)
    return { mode: 'running', value: 'running', sub: 'since the barrier' }
  return { mode: 'idle', value: '—', sub: 'starts at the barrier' }
})

const counter = computed(() =>
  step.value >= DONE
    ? { mode: 'checked', value: `${TOTAL_ACQS.toLocaleString('en-US')} ✓`, sub: 'no update was lost' }
    : { mode: 'counting', value: (tick.value + 1).toLocaleString('en-US'), sub: 'counter++ inside the lock' },
)
</script>

<template>
  <div class="bench-run">
    <p :key="step" class="caption">{{ caption }}</p>

    <svg
      class="stage"
      :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
      role="img"
      aria-label="One benchmark run: threads pinned to both sockets loop on one lock while main times them"
    >
      <!-- Sockets ----------------------------------------------------------->
      <g v-for="node in ([0, 1] as const)" :key="`socket-${node}`" :style="{ '--hue': nodeHue(node) }">
        <rect class="panel" :x="PANEL_X[node]" y="0" :width="PANEL_W" :height="PANEL_H" rx="18" />
        <text class="title" :x="PANEL_X[node] + 18" :y="TITLE_Y">socket {{ node }} · NUMA node {{ node }}</text>
        <text class="cpu-count" :x="PANEL_X[node] + PANEL_W - 18" :y="TITLE_Y" text-anchor="end">
          {{ CPUS_PER_SOCKET }} CPUs
        </text>

        <rect
          v-for="(dx, cpu) in CPU_DX"
          :key="`cpu-${cpu}`"
          class="cpu"
          :class="{ 'is-busy': isBusy(node, cpu) }"
          :x="PANEL_X[node] + dx"
          :y="CPU_Y"
          :width="CPU"
          :height="CPU"
          rx="10"
        />
        <text class="ellipsis" :x="PANEL_X[node] + ELLIPSIS_DX" :y="CPU_CY + 9" text-anchor="middle">⋯</text>

        <rect class="memory" :x="PANEL_X[node] + MEMORY.dx" :y="MEMORY.y" :width="MEMORY.w" :height="MEMORY.h" rx="8" />
        <text class="memory-label" :x="PANEL_X[node] + MEMORY.dx + 14" :y="MEMORY.y + 23">memory</text>
      </g>

      <line class="interconnect" :x1="INTERCONNECT_X" :x2="INTERCONNECT_X" y1="22" :y2="PANEL_H" />
      <text class="interconnect-label" :x="INTERCONNECT_X" y="12" text-anchor="middle">interconnect</text>

      <!-- The lock, in socket 0's memory ------------------------------------->
      <g
        class="lock-chip"
        :class="{ 'is-visible': step >= LOCK_MADE, 'is-new': step === LOCK_MADE }"
        :transform="`translate(${PANEL_X[0] + MEMORY.dx + MEMORY.w - LOCK_CHIP.w - 6} ${MEMORY.y + (MEMORY.h - LOCK_CHIP.h) / 2})`"
      >
        <rect class="lock-ring" x="-5" y="-5" :width="LOCK_CHIP.w + 10" :height="LOCK_CHIP.h + 10" rx="10" />
        <rect class="lock-body" :width="LOCK_CHIP.w" :height="LOCK_CHIP.h" rx="6" />
        <g class="padlock" transform="translate(20 14)">
          <path d="M -4.5 -1 V -4 A 4.5 4.5 0 0 1 4.5 -4 V -1" />
          <rect x="-7" y="-1.5" width="14" height="10" rx="2" />
        </g>
        <text class="lock-text" x="56" y="19" text-anchor="middle">lock</text>
      </g>

      <!-- Barrier ------------------------------------------------------------>
      <rect
        class="barrier"
        :class="{ 'is-visible': step === AT_BARRIER, 'is-opening': step === GO }"
        :x="BARRIER.x"
        :y="BARRIER.y"
        :width="BARRIER.w"
        :height="BARRIER.h"
        rx="18"
      />

      <!-- Shares -------------------------------------------------------------->
      <g
        v-for="w in workers"
        :key="`share-${w.label}`"
        class="share"
        :class="{ 'is-visible': step >= AT_BARRIER }"
        :transform="`translate(${cpuX(w.node, w.cpu)} ${SHARE_Y})`"
      >
        <rect :x="-SHARE.w / 2" :y="-SHARE.h / 2" :width="SHARE.w" :height="SHARE.h" :rx="SHARE.h / 2" />
        <text x="0" y="5" text-anchor="middle">{{ compactCount(PER_THREAD) }}{{ w.done ? ' ✓' : '' }}</text>
      </g>

      <!-- The latest handoff -------------------------------------------------->
      <g
        v-if="handoff"
        :key="tick"
        class="handoff"
        :style="{ '--arc': step >= COUNTED ? (handoff.local ? GREEN : RED) : '#475569' }"
      >
        <path class="handoff-arc" :d="handoff.d" pathLength="1" />
        <path class="handoff-head" :transform="handoff.head" d="M 0 0 L -11 -6 L -11 6 z" />
      </g>

      <!-- Threads -------------------------------------------------------------->
      <g
        v-for="w in workers"
        :key="w.label"
        class="thread"
        :class="{ 'is-visible': w.visible, 'is-done': w.done }"
        :style="{ '--hue': w.hue, transform: w.transform, transitionDelay: w.delay }"
      >
        <circle class="halo" :class="{ 'is-visible': w.holding }" :r="HALO_R" />
        <circle class="body" :class="{ 'is-holding': w.holding }" :r="R" />
        <text class="label" :class="{ 'is-holding': w.holding }" y="5.5" text-anchor="middle">{{ w.label }}</text>
      </g>

      <!-- Barrier counter, above the threads ---------------------------------->
      <g
        class="barrier-pill"
        :class="{ 'is-visible': step === AT_BARRIER, 'is-opening': step === GO }"
        :transform="`translate(${INTERCONNECT_X} ${CPU_CY})`"
      >
        <rect :x="-BARRIER_PILL.w / 2" :y="-BARRIER_PILL.h / 2" :width="BARRIER_PILL.w" :height="BARRIER_PILL.h" rx="16" />
        <text y="5.5" text-anchor="middle">{{ barrierLabel }}</text>
      </g>

      <!-- Cards: clock, counter, handoffs ------------------------------------>
      <g class="card" :class="{ 'is-visible': step >= SPAWNED }">
        <rect :x="CARDS.clock.x" :y="CARD_Y" :width="CARDS.clock.w" :height="CARD_H" rx="14" />
        <text class="card-title" :x="CARDS.clock.x + 16" :y="CARD_Y + CARD_TITLE_DY">main · clock</text>
        <g class="stopwatch" :class="{ 'is-running': clock.mode === 'running' }" :transform="`translate(${STOPWATCH.x} ${STOPWATCH.y})`">
          <rect class="stopwatch-button" x="-4" :y="-STOPWATCH.r - 7" width="8" height="6" rx="1.5" />
          <circle :r="STOPWATCH.r" />
          <rect class="stopwatch-hand" x="-1.5" y="-12" width="3" height="13" rx="1.5" />
        </g>
        <text :key="clock.mode" class="card-value fade-in" :x="CARD_TEXT_X.clock" :y="CARD_Y + CARD_VALUE_DY">{{ clock.value }}</text>
        <text class="card-sub" :x="CARD_TEXT_X.clock" :y="CARD_Y + CARD_SUB_DY">{{ clock.sub }}</text>
      </g>

      <g class="card" :class="{ 'is-visible': step >= GO }">
        <rect :x="CARDS.counter.x" :y="CARD_Y" :width="CARDS.counter.w" :height="CARD_H" rx="14" />
        <text class="card-title" :x="CARDS.counter.x + 16" :y="CARD_Y + CARD_TITLE_DY">shared counter</text>
        <text
          :key="counter.mode"
          class="card-value fade-in"
          :class="{ 'is-checked': counter.mode === 'checked' }"
          :x="CARD_TEXT_X.counter"
          :y="CARD_Y + CARD_VALUE_DY"
        >
          {{ counter.value }}
        </text>
        <text class="card-sub" :x="CARD_TEXT_X.counter" :y="CARD_Y + CARD_SUB_DY">{{ counter.sub }}</text>
      </g>

      <g class="card" :class="{ 'is-visible': step >= COUNTED }">
        <rect :x="CARDS.handoffs.x" :y="CARD_Y" :width="CARDS.handoffs.w" :height="CARD_H" rx="14" />
        <text class="card-title" :x="CARDS.handoffs.x + 16" :y="CARD_Y + CARD_TITLE_DY">lock handoffs</text>
        <template v-if="step < DONE">
          <text class="card-value" :x="CARD_TEXT_X.handoffs" :y="CARD_Y + CARD_VALUE_DY">
            <tspan :fill="GREEN">local {{ tally.local }}</tspan>
            <tspan dx="18" :fill="RED">remote {{ tally.remote }}</tspan>
          </text>
          <text class="card-sub" :x="CARD_TEXT_X.handoffs" :y="CARD_Y + CARD_SUB_DY">previous owner on the same node?</text>
        </template>
        <template v-else-if="step === DONE">
          <text class="card-value fade-in" :x="CARD_TEXT_X.handoffs" :y="CARD_Y + CARD_VALUE_DY">
            <tspan :fill="GREEN">local</tspan> + <tspan :fill="RED">remote</tspan> = {{ TOTAL }}
          </text>
          <text class="card-sub" :x="CARD_TEXT_X.handoffs" :y="CARD_Y + CARD_SUB_DY">one per acquisition</text>
        </template>
        <template v-else>
          <text class="card-value fade-in" :x="CARD_TEXT_X.handoffs" :y="CARD_Y + CARD_VALUE_DY">
            <tspan :fill="RED">remote</tspan> ÷ {{ TOTAL }}
          </text>
          <text class="card-sub" :x="CARD_TEXT_X.handoffs" :y="CARD_Y + CARD_SUB_DY">= remote share (%)</text>
        </template>
      </g>

      <!-- main: drawn last, it moves from socket 0 down to its clock -->
      <g
        class="main"
        :class="{ 'is-visible': step >= LOCK_MADE }"
        :style="{ transform: `translate(${mainAt.x}px, ${mainAt.y}px)` }"
      >
        <circle :r="R" />
        <text y="4.5" text-anchor="middle">main</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.bench-run {
  --ink: #1e293b;
  --slate: #475569;
  --amber: #f59e0b;
  --amber-fill: #fef3c7;
  --green: #1f9d55;
  --move-ms: 800ms;

  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
}

.caption {
  /* Room for two lines, so the stage doesn't jump between steps. */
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
  overflow: visible;
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
}

/* Sockets ------------------------------------------------------------------- */
.panel {
  fill: hsl(var(--hue) 70% 55% / 0.06);
  stroke: hsl(var(--hue) 60% 55% / 0.35);
  stroke-width: 1.5;
}

.title {
  fill: hsl(var(--hue) 55% 45%);
  font: 600 15px/1 'Fira Code', ui-monospace, monospace;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.cpu-count {
  fill: var(--slate);
  font: 600 15px/1 'Fira Code', ui-monospace, monospace;
}

.cpu {
  fill: white;
  stroke: hsl(var(--hue) 60% 55% / 0.45);
  stroke-width: 2;
  transition:
    fill 400ms,
    stroke 400ms;
}

.cpu.is-busy {
  fill: hsl(var(--hue) 80% 95%);
  stroke: hsl(var(--hue) 60% 50%);
}

.ellipsis {
  fill: hsl(var(--hue) 50% 55%);
  font-size: 28px;
  font-weight: 700;
}

.memory {
  fill: hsl(var(--hue) 40% 92%);
  stroke: hsl(var(--hue) 40% 70%);
  stroke-width: 1.5;
}

.memory-label {
  fill: hsl(var(--hue) 40% 35%);
  font: 600 15px/1 'Fira Code', ui-monospace, monospace;
}

.interconnect {
  stroke: rgb(0 0 0 / 0.18);
  stroke-width: 2;
  stroke-dasharray: 6 5;
}

.interconnect-label {
  fill: var(--slate);
  font: 500 13px/1 'Fira Code', ui-monospace, monospace;
}

/* The lock ------------------------------------------------------------------ */
.lock-chip {
  opacity: 0;
  transition: opacity 400ms;
}

.lock-chip.is-visible {
  opacity: 1;
}

.lock-body {
  fill: var(--ink);
}

.lock-ring {
  fill: var(--amber-fill);
  stroke: var(--amber);
  stroke-width: 2.5;
  opacity: 0;
  transition: opacity 300ms;
}

.lock-chip.is-new .lock-ring {
  opacity: 1;
}

.padlock path {
  fill: none;
  stroke: white;
  stroke-width: 2;
}

.padlock rect {
  fill: white;
}

.lock-text {
  fill: white;
  font: 700 15px/1 'Fira Code', ui-monospace, monospace;
}

/* Barrier ------------------------------------------------------------------- */
.barrier,
.barrier-pill {
  opacity: 0;
  transition: opacity 400ms;
}

.barrier.is-visible,
.barrier-pill.is-visible,
.barrier-pill.is-opening {
  opacity: 1;
}

/* Once main arrives the count reads n+1/n+1 for a moment, then the barrier opens. */
.barrier.is-opening {
  opacity: 0;
  transition: opacity 400ms 500ms;
}

.barrier-pill.is-opening {
  opacity: 0;
  transition: opacity 400ms 900ms;
}

.barrier {
  fill: var(--amber-fill);
  fill-opacity: 0.6;
  stroke: var(--amber);
  stroke-width: 2.5;
  stroke-dasharray: 8 6;
}

.barrier-pill rect {
  fill: white;
  stroke: var(--amber);
  stroke-width: 2.5;
}

.barrier-pill text {
  fill: #92400e;
  font: 700 15px/1 'Fira Code', ui-monospace, monospace;
}

/* Shares -------------------------------------------------------------------- */
.share {
  opacity: 0;
  transition: opacity 400ms;
}

.share.is-visible {
  opacity: 1;
}

.share rect {
  fill: var(--slate);
}

.share text {
  fill: white;
  font: 700 15px/1 'Fira Code', ui-monospace, monospace;
}

/* Handoffs ------------------------------------------------------------------ */
.handoff-arc {
  fill: none;
  stroke: var(--arc);
  stroke-width: 3.5;
  stroke-linecap: round;
  stroke-dasharray: 1;
  animation: draw 420ms ease-out both;
}

.handoff-head {
  fill: var(--arc);
  animation: fade-in 150ms ease-out 360ms both;
}

@keyframes draw {
  from {
    stroke-dashoffset: 1;
  }
  to {
    stroke-dashoffset: 0;
  }
}

/* Threads ------------------------------------------------------------------- */
.thread {
  opacity: 0;
  transition:
    transform var(--move-ms) cubic-bezier(0.65, 0, 0.35, 1),
    opacity 400ms;
}

.thread.is-visible {
  opacity: 1;
}

.thread.is-done {
  opacity: 0.45;
}

.body {
  fill: white;
  stroke: hsl(var(--hue) 60% 55%);
  stroke-width: 2.5;
  transition: fill 250ms 300ms;
}

.body.is-holding {
  fill: hsl(var(--hue) 70% 55%);
}

.label {
  fill: hsl(var(--hue) 55% 40%);
  font: 700 16px/1 'Fira Code', ui-monospace, monospace;
  transition: fill 250ms 300ms;
}

.label.is-holding {
  fill: white;
}

/* The lock holder, as on the HCLH slide; it lights up as the arc lands. */
.halo {
  fill: none;
  stroke: var(--green);
  stroke-width: 4;
  filter: drop-shadow(0 0 6px rgb(31 157 85 / 0.5));
  opacity: 0;
  transition: opacity 150ms;
}

.halo.is-visible {
  opacity: 1;
  transition: opacity 250ms 300ms;
}

.main {
  opacity: 0;
  transition:
    transform var(--move-ms) cubic-bezier(0.65, 0, 0.35, 1),
    opacity 400ms;
}

.main.is-visible {
  opacity: 1;
}

.main circle {
  fill: var(--ink);
  stroke: white;
  stroke-width: 2;
}

.main text {
  fill: white;
  font: 700 13px/1 'Fira Code', ui-monospace, monospace;
}

/* Cards --------------------------------------------------------------------- */
.card {
  opacity: 0;
  transition: opacity 400ms;
}

.card.is-visible {
  opacity: 1;
}

.card > rect {
  fill: #f8fafc;
  stroke: #cbd5e1;
  stroke-width: 1.5;
}

.card-title {
  fill: var(--slate);
  font: 600 13px/1 'Fira Code', ui-monospace, monospace;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.card-value {
  fill: var(--ink);
  font-size: 25px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.card-value.is-checked {
  fill: var(--green);
}

.card-sub {
  fill: var(--slate);
  font-size: 15px;
}

.stopwatch circle {
  fill: white;
  stroke: var(--ink);
  stroke-width: 2.5;
}

.stopwatch-button {
  fill: var(--ink);
}

.stopwatch-hand {
  fill: var(--ink);
  transform-box: fill-box;
  transform-origin: 50% 88%;
}

.stopwatch.is-running .stopwatch-hand {
  fill: #dc2626;
  animation: spin 1.2s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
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
  .fade-in,
  .handoff-arc,
  .handoff-head,
  .stopwatch.is-running .stopwatch-hand {
    animation: none;
  }

  .cpu,
  .lock-chip,
  .lock-ring,
  .barrier,
  .barrier-pill,
  .share,
  .thread,
  .body,
  .label,
  .halo,
  .main,
  .card {
    transition: none !important;
  }
}
</style>
