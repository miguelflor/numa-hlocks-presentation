<script setup lang="ts">
import { computed } from 'vue'
import { PANEL_W, PANEL_X, STAGE_W, nodeHue } from './numaModel'

/**
 * Click-driven walk through HCLH on two NUMA nodes.
 *
 *   1  A1 and B1 find their local queue NULL: both become cluster masters
 *   2  the masters start their combining delay (the ring starts filling)
 *   3  A2 and B2 line up behind their masters
 *   4  A3 lines up too; the delay runs out
 *   5  each master swaps its local tail back to NULL: the slice is closed
 *   6  A1 splices its slice onto the global queue with one swap
 *   7  B1 splices its slice behind A3 with one swap
 *   8  A4 finds its local queue NULL again: next cluster master
 *   9  every thread waits on the one before it, as in plain CLH
 *
 * Arrows are `pred` pointers (a thread points to the one it waits on), as
 * on the CLH slides. Everything drawn is a pure function of `step`, so going
 * back or jumping to any click renders the right picture. The slide must
 * declare `clicks: 9` (one less than the number of captions).
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

const FIRST_MASTERS = 1
const DELAY_START = 2
const DELAY_CLICKS = 3
const CLOSE = 5
/** Click at which each node's slice enters the global queue: A's wins the swap. */
const SPLICE_AT: Record<NodeId, number> = { 0: 6, 1: 7 }
const NEXT_MASTER = 8
const FLOW = 9

const CAPTIONS = [
  'Each NUMA node has its own local queue. All nodes share one global queue.',
  'A1 and B1 arrive and find their local queue NULL: each becomes its node’s cluster master.',
  'A master does not join the global queue right away: it waits a combining delay.',
  'Meanwhile A2 and B2 arrive. Their local queue is not NULL, so they just line up behind their master.',
  'A3 joins too. The longer the delay, the bigger the group.',
  'Delay over: each master swaps its local tail back to NULL. Everyone in line is now one slice.',
  'A1 swaps the global tail first: its whole slice enters the global queue at once.',
  'Then B1 swaps: its slice goes behind A3. 5 threads, only 2 global swaps.',
  'A4 arrives and finds its local queue NULL again: it is the next cluster master.',
  'From here it is plain CLH: each thread waits on the one before it. Only 1 of 4 links crosses nodes.',
] as const

type NodeId = 0 | 1

interface Thread {
  label: string
  node: NodeId
  arrivesAt: number
  /** Position in its node's local queue; slot 0 is the cluster master. */
  slot: number
  /** Click at which this master starts its combining delay. */
  delayFrom?: number
  /** Whether its slice is closed and spliced during the walk-through. */
  spliced: boolean
}

/** Spliced threads are listed in global queue order (A's slice wins the swap). */
const THREADS: readonly Thread[] = [
  { label: 'A1', node: 0, arrivesAt: FIRST_MASTERS, slot: 0, delayFrom: DELAY_START, spliced: true },
  { label: 'A2', node: 0, arrivesAt: 3, slot: 1, spliced: true },
  { label: 'A3', node: 0, arrivesAt: 4, slot: 2, spliced: true },
  { label: 'B1', node: 1, arrivesAt: FIRST_MASTERS, slot: 0, delayFrom: DELAY_START, spliced: true },
  { label: 'B2', node: 1, arrivesAt: 3, slot: 1, spliced: true },
  { label: 'A4', node: 0, arrivesAt: NEXT_MASTER, slot: 0, delayFrom: NEXT_MASTER, spliced: false },
]

const NODES = [0, 1] as const
const globalOrder = THREADS.filter((thread) => thread.spliced)

// ---------------------------------------------------------------------------
// Geometry, in SVG user units
// ---------------------------------------------------------------------------

const VIEW_W = STAGE_W
const VIEW_H = 356
const PANEL_H = 204
const R = 22
const SLOT_OFFSET = 90
const SLOT_GAP = 85
const DETACHED_Y = 88
const LOCAL_Y = 124
const LOCAL_TAIL_Y = 164
const LANE_TOP = 236
const LANE_H = 80
const GLOBAL_Y = LANE_TOP + LANE_H / 2
const GLOBAL_TAIL_Y = 326
const TAIL_W = 110
const TAIL_H = 26
const BRACKET_PAD = 36
const RING_R = R + 7
const RING_LENGTH = 2 * Math.PI * RING_R
const INTERCONNECT_X = (PANEL_X[0] + PANEL_W + PANEL_X[1]) / 2

/** Global queue slots sit right under the local ones, so a splice is a drop. */
const slotX = (node: NodeId, slot: number) => PANEL_X[node] + SLOT_OFFSET + slot * SLOT_GAP

// ---------------------------------------------------------------------------
// View model
// ---------------------------------------------------------------------------

const step = computed(() =>
  Math.max(0, Math.min(Math.trunc(props.step), CAPTIONS.length - 1)),
)

type Place = 'hidden' | 'local' | 'detached' | 'global'

function placeOf(thread: Thread, now: number): Place {
  if (now < thread.arrivesAt) return 'hidden'
  if (!thread.spliced || now < CLOSE) return 'local'
  return now < SPLICE_AT[thread.node] ? 'detached' : 'global'
}

const PLACE_Y: Record<Place, number> = {
  hidden: LOCAL_Y - 20,
  local: LOCAL_Y,
  detached: DETACHED_Y,
  global: GLOBAL_Y,
}

/** Fraction of the combining delay elapsed, or null while not waiting. */
function delayProgress(thread: Thread, now: number): number | null {
  if (thread.delayFrom === undefined) return null
  const elapsed = now - thread.delayFrom + 1
  return elapsed >= 1 && elapsed <= DELAY_CLICKS ? elapsed / DELAY_CLICKS : null
}

const threads = computed(() =>
  THREADS.map((thread) => {
    const place = placeOf(thread, step.value)
    const delay = delayProgress(thread, step.value)
    return {
      ...thread,
      place,
      x: slotX(thread.node, thread.slot),
      y: PLACE_Y[place],
      master: thread.slot === 0 && (place === 'local' || place === 'detached'),
      delay,
      holder: step.value >= FLOW && thread === globalOrder[0],
    }
  }),
)

/** Per node: who its local tail points to (null means NULL), and its slice. */
const nodes = computed(() =>
  NODES.map((node) => {
    const local = threads.value.filter((t) => t.node === node && t.place === 'local')
    const tail = local.reduce<(typeof local)[number] | null>(
      (last, t) => (last === null || t.slot > last.slot ? t : last),
      null,
    )
    const slice = globalOrder.filter((t) => t.node === node)
    const sliceStart = slotX(node, 0) - BRACKET_PAD
    const sliceEnd = slotX(node, slice.length - 1) + BRACKET_PAD

    return {
      node,
      hue: nodeHue(node),
      tailX: tail?.x ?? slotX(node, 0),
      tailIsNull: tail === null,
      delaying: threads.value.some((t) => t.node === node && t.delay !== null),
      slice: {
        visible: step.value >= CLOSE,
        y: step.value >= SPLICE_AT[node] ? GLOBAL_Y : DETACHED_Y,
        x: sliceStart,
        width: sliceEnd - sliceStart,
      },
    }
  }),
)

/** The global tail points to the last thread of the latest spliced slice. */
const globalTail = computed(() => {
  const spliced = globalOrder.filter((t) => step.value >= SPLICE_AT[t.node])
  const last = spliced[spliced.length - 1]
  return { visible: last !== undefined, x: last ? slotX(last.node, last.slot) : 0 }
})

/** `pred` pointers between neighbours in the global queue: `from` waits on `to`. */
const links = computed(() =>
  globalOrder.slice(1).map((from, index) => {
    const to = globalOrder[index]
    return {
      key: `${from.label}-${to.label}`,
      x1: slotX(from.node, from.slot) - R - 4,
      x2: slotX(to.node, to.slot) + R + 8,
      remote: from.node !== to.node,
      delay: `${index * 250}ms`,
    }
  }),
)

const showLinks = computed(() => step.value >= FLOW)
const caption = computed(() => CAPTIONS[step.value])
</script>

<template>
  <div class="hclh-demo">
    <p :key="step" class="caption">{{ caption }}</p>

    <svg
      class="stage"
      :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
      role="img"
      aria-label="HCLH lock: local queues per NUMA node spliced onto a global queue"
    >
      <defs>
        <marker id="hclh-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#475569" />
        </marker>
        <marker id="hclh-arrow-local" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#1f9d55" />
        </marker>
        <marker id="hclh-arrow-remote" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#d7263d" />
        </marker>
      </defs>

      <!-- NUMA nodes -->
      <g v-for="node in nodes" :key="`panel-${node.node}`" :style="{ '--hue': node.hue }">
        <rect class="panel" :x="PANEL_X[node.node]" y="0" :width="PANEL_W" :height="PANEL_H" rx="18" />
        <text class="title" :x="PANEL_X[node.node] + 18" y="26">NUMA node {{ node.node }}</text>
        <text
          class="delay-label"
          :class="{ 'is-visible': node.delaying }"
          :x="PANEL_X[node.node] + PANEL_W - 18"
          y="26"
          text-anchor="end"
        >
          ⏱ combining delay
        </text>
      </g>

      <!-- Interconnect -->
      <line class="interconnect" :x1="INTERCONNECT_X" :x2="INTERCONNECT_X" y1="24" :y2="LANE_TOP + LANE_H" />
      <text class="interconnect-label" :x="INTERCONNECT_X" y="12" text-anchor="middle">interconnect</text>

      <!-- Global queue -->
      <text class="title global-title" :x="PANEL_X[0] + 18" :y="LANE_TOP - 10">global queue</text>
      <rect class="lane" :x="PANEL_X[0]" :y="LANE_TOP" :width="VIEW_W - 2 * PANEL_X[0]" :height="LANE_H" rx="18" />

      <!-- Local tails -->
      <g
        v-for="node in nodes"
        :key="`tail-${node.node}`"
        class="tail"
        :class="{ 'is-null': node.tailIsNull }"
        :style="{ transform: `translate(${node.tailX}px, ${LOCAL_TAIL_Y}px)` }"
      >
        <line class="tail-pointer" x1="0" x2="0" y1="0" :y2="LOCAL_Y + R + 6 - LOCAL_TAIL_Y" marker-end="url(#hclh-arrow)" />
        <rect class="tail-box" :x="-TAIL_W / 2" y="0" :width="TAIL_W" :height="TAIL_H" rx="6" />
        <text class="tail-text" x="0" y="18" text-anchor="middle">
          {{ node.tailIsNull ? 'tail = NULL' : 'local tail' }}
        </text>
      </g>

      <!-- Global tail -->
      <g
        class="tail global-tail"
        :class="{ 'is-visible': globalTail.visible }"
        :style="{ transform: `translate(${globalTail.x}px, ${GLOBAL_TAIL_Y}px)` }"
      >
        <line class="tail-pointer" x1="0" x2="0" y1="0" :y2="GLOBAL_Y + R + 6 - GLOBAL_TAIL_Y" marker-end="url(#hclh-arrow)" />
        <rect class="tail-box" :x="-TAIL_W / 2" y="0" :width="TAIL_W" :height="TAIL_H" rx="6" />
        <text class="tail-text" x="0" y="18" text-anchor="middle">global tail</text>
      </g>

      <!-- Slices -->
      <g
        v-for="node in nodes"
        :key="`slice-${node.node}`"
        class="slice"
        :class="{ 'is-visible': node.slice.visible }"
        :style="{ '--hue': node.hue, transform: `translateY(${node.slice.y}px)` }"
      >
        <rect class="slice-box" :x="node.slice.x" y="-32" :width="node.slice.width" height="64" rx="14" />
        <rect class="slice-pill" :x="node.slice.x + node.slice.width - 62" y="-41" width="48" height="18" rx="9" />
        <text class="slice-text" :x="node.slice.x + node.slice.width - 38" y="-28" text-anchor="middle">slice</text>
      </g>

      <!-- pred pointers along the global queue -->
      <line
        v-for="link in links"
        :key="link.key"
        class="link"
        :class="{ 'is-visible': showLinks, remote: link.remote }"
        :style="{ transitionDelay: showLinks ? link.delay : '0ms' }"
        :x1="link.x1"
        :x2="link.x2"
        :y1="GLOBAL_Y"
        :y2="GLOBAL_Y"
        pathLength="1"
        :marker-end="`url(#hclh-arrow-${link.remote ? 'remote' : 'local'})`"
      />

      <!-- Threads -->
      <g
        v-for="thread in threads"
        :key="thread.label"
        class="thread"
        :class="{ 'is-visible': thread.place !== 'hidden' }"
        :style="{ '--hue': nodeHue(thread.node), transform: `translate(${thread.x}px, ${thread.y}px)` }"
      >
        <circle class="halo" :class="{ 'is-visible': thread.holder }" cx="0" cy="0" :r="R + 9" />
        <circle
          class="ring"
          :class="{ 'is-visible': thread.delay !== null }"
          cx="0"
          cy="0"
          :r="RING_R"
          :stroke-dasharray="RING_LENGTH"
          :stroke-dashoffset="RING_LENGTH * (1 - (thread.delay ?? 1))"
        />
        <circle class="body" :class="{ master: thread.master }" cx="0" cy="0" :r="R" />
        <text class="label" :class="{ master: thread.master }" x="0" y="5" text-anchor="middle">
          {{ thread.label }}
        </text>

        <g class="badge" :class="{ 'is-visible': thread.master }">
          <rect x="-54" :y="-R - 30" width="108" height="19" rx="9.5" />
          <text x="0" :y="-R - 16.5" text-anchor="middle">cluster master</text>
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.hclh-demo {
  --slate: #475569;
  --amber: #d97706;
  --green: #1f9d55;
  --red: #d7263d;

  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
}

.caption {
  min-height: 3em;
  max-width: 880px;
  margin: 0;
  font-size: 1rem;
  line-height: 1.5;
  animation: fade-in 350ms ease-out both;
}

.stage {
  width: 100%;
  max-height: 360px;
  overflow: visible;
}

/* Nodes and lanes --------------------------------------------------------- */
.panel {
  fill: hsl(var(--hue) 70% 55% / 0.06);
  stroke: hsl(var(--hue) 60% 55% / 0.35);
  stroke-width: 1.5;
}

.title {
  fill: hsl(var(--hue) 55% 45%);
  font: 600 13px/1 ui-monospace, monospace;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.global-title {
  fill: var(--slate);
}

.lane {
  fill: rgb(71 85 105 / 0.05);
  stroke: rgb(71 85 105 / 0.3);
  stroke-width: 1.5;
}

.interconnect {
  stroke: rgb(0 0 0 / 0.18);
  stroke-width: 2;
  stroke-dasharray: 6 5;
}

.interconnect-label {
  fill: currentColor;
  font: 500 12px/1 ui-monospace, monospace;
  opacity: 0.55;
}

.delay-label {
  fill: var(--amber);
  font: 600 13px/1 ui-monospace, monospace;
  opacity: 0;
  transition: opacity 300ms;
}

.delay-label.is-visible {
  opacity: 1;
  animation: pulse 1.2s ease-in-out infinite;
}

/* Tails ------------------------------------------------------------------- */
.tail {
  transition:
    transform 800ms cubic-bezier(0.65, 0, 0.35, 1),
    opacity 400ms;
}

.tail-pointer {
  stroke: var(--slate);
  stroke-width: 2.5;
  transition: opacity 300ms;
}

.tail-box {
  fill: var(--slate);
  stroke: var(--slate);
  stroke-width: 1.5;
  transition: fill 300ms;
}

.tail-text {
  fill: white;
  font: 700 13px/1 ui-monospace, monospace;
  transition: fill 300ms;
}

.tail.is-null .tail-pointer {
  opacity: 0;
}

.tail.is-null .tail-box {
  fill: white;
  stroke-dasharray: 5 4;
}

.tail.is-null .tail-text {
  fill: var(--slate);
}

.global-tail {
  opacity: 0;
}

.global-tail.is-visible {
  opacity: 1;
}

/* Slices ------------------------------------------------------------------ */
.slice {
  opacity: 0;
  transition:
    transform 900ms cubic-bezier(0.65, 0, 0.35, 1),
    opacity 400ms;
}

.slice.is-visible {
  opacity: 1;
}

.slice-box {
  fill: hsl(var(--hue) 70% 55% / 0.08);
  stroke: hsl(var(--hue) 60% 50%);
  stroke-width: 2;
  stroke-dasharray: 7 5;
}

.slice-pill {
  fill: hsl(var(--hue) 60% 50%);
}

.slice-text {
  fill: white;
  font: 700 11px/1 ui-monospace, monospace;
}

/* Links ------------------------------------------------------------------- */
.link {
  stroke: var(--green);
  stroke-width: 3;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  opacity: 0;
  transition:
    stroke-dashoffset 500ms ease-out,
    opacity 200ms;
}

.link.remote {
  stroke: var(--red);
}

.link.is-visible {
  stroke-dashoffset: 0;
  opacity: 1;
}

/* Threads ----------------------------------------------------------------- */
.thread {
  opacity: 0;
  transition:
    transform 900ms cubic-bezier(0.65, 0, 0.35, 1),
    opacity 400ms;
}

.thread.is-visible {
  opacity: 1;
}

.body {
  fill: white;
  stroke: hsl(var(--hue) 60% 55%);
  stroke-width: 2.5;
  transition: fill 300ms;
}

.body.master {
  fill: hsl(var(--hue) 70% 55%);
}

.label {
  fill: hsl(var(--hue) 55% 40%);
  font: 700 14px/1 ui-monospace, monospace;
  transition: fill 300ms;
}

.label.master {
  fill: white;
}

/* The combining delay: a timer ring that fills up click by click. */
.ring {
  fill: none;
  stroke: var(--amber);
  stroke-width: 4;
  stroke-linecap: round;
  opacity: 0;
  transform: rotate(-90deg);
  transition:
    stroke-dashoffset 700ms ease-in-out,
    opacity 300ms;
}

.ring.is-visible {
  opacity: 1;
}

/* The lock itself. */
.halo {
  fill: none;
  stroke: var(--green);
  stroke-width: 4;
  filter: drop-shadow(0 0 6px rgb(31 157 85 / 0.5));
  opacity: 0;
  transition: opacity 300ms;
}

.halo.is-visible {
  opacity: 1;
}

.badge {
  opacity: 0;
  transition: opacity 300ms;
}

.badge.is-visible {
  opacity: 1;
}

.badge rect {
  fill: #1e293b;
}

.badge text {
  fill: white;
  font: 600 11px/1 ui-monospace, monospace;
}

/* Animations -------------------------------------------------------------- */
@keyframes fade-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}

@keyframes pulse {
  50% {
    opacity: 0.45;
  }
}

@media (prefers-reduced-motion: reduce) {
  .caption,
  .delay-label.is-visible {
    animation: none;
  }

  .tail,
  .slice,
  .thread,
  .link,
  .ring {
    transition: none;
  }
}
</style>
