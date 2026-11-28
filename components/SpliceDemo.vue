<script setup lang="ts">
import { computed } from 'vue'
import { PANEL_X, nodeHue } from './numaModel'

/**
 * Close-up of the two splices from the previous slide, starting from an
 * empty global queue (only the dummy node). Arrows are `pred` pointers and
 * tails; the code each cluster master runs is shown above the picture.
 *
 *   0     both slices are ready; the global tail points to the dummy
 *   1..3  A1: close node 0's queue, splice, link to the dummy
 *   4..6  B1: close node 1's queue, splice, link to A3
 *
 * Everything drawn is a pure function of `step`. The slide must declare
 * `clicks: 6` (one less than the number of scenes).
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

type NodeId = 0 | 1
type MasterId = 'A1' | 'B1'
type ThreadId = MasterId | 'A2' | 'A3' | 'B2'
type BoxId = 'dummy' | 'localTail0' | 'localTail1' | 'globalTail'
type Anchor = ThreadId | BoxId

// ---------------------------------------------------------------------------
// Code shown above the picture
// ---------------------------------------------------------------------------

const CODE = [
  'local_tail  = swap(local_queue, NULL);',
  'global_head = swap(global_queue, local_tail);',
  'me->pred    = global_head;',
] as const

/** What each line returns when run by each master. */
const RESULTS: Record<MasterId, readonly string[]> = {
  A1: ['A3', 'dummy', 'dummy'],
  B1: ['B2', 'A3', 'A3'],
}

// ---------------------------------------------------------------------------
// Geometry, in SVG user units
// ---------------------------------------------------------------------------

const VIEW_W = 920
const VIEW_H = 262
const R = 22
const PANEL_W = 380
const PANEL_H = 150
const PANELS = [0, 1].map((node) => ({ node: node as NodeId, x: PANEL_X[node] }))
const INTERCONNECT_X = (PANEL_X[0] + PANEL_W + PANEL_X[1]) / 2
const LANE = { x: 230, y: 186, w: 460, h: 76 }
const THREAD_Y = 92
const GLOBAL_Y = LANE.y + LANE.h / 2
const SLOT_GAP = 84
const TAIL_W = 96
const TAIL_H = 28
const LOCAL_TAIL_Y = 32

const slotX = (node: NodeId, slot: number) => PANEL_X[node] + 62 + slot * SLOT_GAP

const THREADS: Record<ThreadId, { node: NodeId; x: number }> = {
  A1: { node: 0, x: slotX(0, 0) },
  A2: { node: 0, x: slotX(0, 1) },
  A3: { node: 0, x: slotX(0, 2) },
  B1: { node: 1, x: slotX(1, 0) },
  B2: { node: 1, x: slotX(1, 1) },
}

const BOXES: Record<BoxId, { x: number; y: number; w: number; h: number }> = {
  localTail0: { x: PANEL_X[0] + PANEL_W - 66, y: LOCAL_TAIL_Y, w: TAIL_W, h: TAIL_H },
  localTail1: { x: PANEL_X[1] + PANEL_W - 66, y: LOCAL_TAIL_Y, w: TAIL_W, h: TAIL_H },
  dummy: { x: LANE.x + 100, y: GLOBAL_Y, w: 72, h: 34 },
  globalTail: { x: LANE.x + 330, y: GLOBAL_Y, w: TAIL_W + 10, h: TAIL_H },
}

const MASTERS: Record<NodeId, MasterId> = { 0: 'A1', 1: 'B1' }
const SLICES: Record<NodeId, readonly ThreadId[]> = { 0: ['A1', 'A2', 'A3'], 1: ['B1', 'B2'] }

/** Encloses a node's slice with the master's `pred = NULL` label. */
function sliceBox(node: NodeId) {
  const members = SLICES[node]
  const first = THREADS[members[0]].x
  const last = THREADS[members[members.length - 1]].x
  return { x: first - 44, y: THREAD_Y - 30, w: last - first + 88, h: 30 + R + 28 }
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

interface Scene {
  caption: string
  /** The master running the code on this click, and the line it runs. */
  master: MasterId | null
  running: number
  localTails: Record<NodeId, ThreadId | null>
  globalTail: Anchor
  /** Masters already linked behind the old global tail. */
  linked: readonly MasterId[]
}

const OPEN = { 0: 'A3', 1: 'B2' } as const
const A_CLOSED = { 0: null, 1: 'B2' } as const
const BOTH_CLOSED = { 0: null, 1: null } as const

const SCENES: readonly Scene[] = [
  {
    caption: 'Both combining delays are over. The global queue holds only the dummy node.',
    master: null,
    running: -1,
    localTails: OPEN,
    globalTail: 'dummy',
    linked: [],
  },
  {
    caption: 'A1, swap 1: node 0’s local tail becomes NULL and returns A3. Its slice is closed.',
    master: 'A1',
    running: 0,
    localTails: A_CLOSED,
    globalTail: 'dummy',
    linked: [],
  },
  {
    caption: 'A1, swap 2: the global tail becomes A3 and returns the dummy.',
    master: 'A1',
    running: 1,
    localTails: A_CLOSED,
    globalTail: 'A3',
    linked: [],
  },
  {
    caption: 'A1 links to the dummy. The dummy is not waiting, so A1 takes the lock.',
    master: 'A1',
    running: 2,
    localTails: A_CLOSED,
    globalTail: 'A3',
    linked: ['A1'],
  },
  {
    caption: 'B1, swap 1: node 1’s local tail becomes NULL and returns B2. Its slice is closed.',
    master: 'B1',
    running: 0,
    localTails: BOTH_CLOSED,
    globalTail: 'A3',
    linked: ['A1'],
  },
  {
    caption: 'B1, swap 2: the global tail becomes B2 and returns A3.',
    master: 'B1',
    running: 1,
    localTails: BOTH_CLOSED,
    globalTail: 'B2',
    linked: ['A1'],
  },
  {
    caption: 'B1 links to A3. Two swaps per slice, and only this link crosses nodes.',
    master: 'B1',
    running: 2,
    localTails: BOTH_CLOSED,
    globalTail: 'B2',
    linked: ['A1', 'B1'],
  },
]

const step = computed(() => Math.max(0, Math.min(Math.trunc(props.step), SCENES.length - 1)))
const scene = computed(() => SCENES[step.value])

// ---------------------------------------------------------------------------
// Code view model
// ---------------------------------------------------------------------------

const codeHeader = computed(() =>
  scene.value.master === null ? '// each cluster master runs' : `// cluster master ${scene.value.master}`,
)

const codeLines = computed(() => {
  const { master, running } = scene.value
  return CODE.map((text, index) => ({
    text,
    state: index === running ? 'running' : index < running ? 'done' : 'pending',
    result: master !== null && index <= running ? RESULTS[master][index] : null,
  }))
})

// ---------------------------------------------------------------------------
// Arrows
// ---------------------------------------------------------------------------

interface Point {
  x: number
  y: number
}

interface Arrow {
  key: string
  from: Anchor
  to: Anchor
  kind: 'pred' | 'tail'
  /** Sideways offset of the curve's control point; 0 draws a straight line. */
  bend?: number
}

const START_GAP = 3
const END_GAP = 9

function center(anchor: Anchor): Point {
  if (anchor in BOXES) return BOXES[anchor as BoxId]
  return { x: THREADS[anchor as ThreadId].x, y: THREAD_Y }
}

/** Distance from an anchor's centre to its outline along a unit vector. */
function edgeDistance(anchor: Anchor, ux: number, uy: number): number {
  if (!(anchor in BOXES)) return R
  const { w, h } = BOXES[anchor as BoxId]
  const alongX = ux === 0 ? Infinity : w / 2 / Math.abs(ux)
  const alongY = uy === 0 ? Infinity : h / 2 / Math.abs(uy)
  return Math.min(alongX, alongY)
}

function unit(from: Point, to: Point): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length }
}

/** A quadratic curve between two anchors, trimmed to their outlines. */
function arrowPath({ from, to, bend = 0 }: Arrow): string {
  const a = center(from)
  const b = center(to)
  const along = unit(a, b)
  const control = {
    x: (a.x + b.x) / 2 - along.y * bend,
    y: (a.y + b.y) / 2 + along.x * bend,
  }
  const out = unit(a, control)
  const into = unit(control, b)
  const startGap = edgeDistance(from, out.x, out.y) + START_GAP
  const endGap = edgeDistance(to, -into.x, -into.y) + END_GAP
  const start = { x: a.x + out.x * startGap, y: a.y + out.y * startGap }
  const end = { x: b.x - into.x * endGap, y: b.y - into.y * endGap }
  return `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`
}

const QUEUED: readonly Arrow[] = [
  { key: 'A2>A1', from: 'A2', to: 'A1', kind: 'pred' },
  { key: 'A3>A2', from: 'A3', to: 'A2', kind: 'pred' },
  { key: 'B2>B1', from: 'B2', to: 'B1', kind: 'pred' },
]

/** Where each master links once it has spliced; B1's link dips under node 0's tail. */
const MASTER_LINKS: Record<MasterId, Arrow> = {
  A1: { key: 'A1>dummy', from: 'A1', to: 'dummy', kind: 'pred' },
  B1: { key: 'B1>A3', from: 'B1', to: 'A3', kind: 'pred', bend: -80 },
}

function sceneArrows(s: Scene): Arrow[] {
  const arrows: Arrow[] = [...QUEUED, ...s.linked.map((master) => MASTER_LINKS[master])]
  arrows.push({ key: `globalTail>${s.globalTail}`, from: 'globalTail', to: s.globalTail, kind: 'tail' })
  for (const node of [0, 1] as const) {
    const tail = s.localTails[node]
    if (tail !== null) {
      arrows.push({ key: `localTail${node}>${tail}`, from: `localTail${node}`, to: tail, kind: 'tail' })
    }
  }
  return arrows
}

/** Every arrow that appears in any scene, so each one can draw in and out. */
const ALL_ARROWS: Arrow[] = [
  ...new Map(SCENES.flatMap(sceneArrows).map((arrow) => [arrow.key, arrow])).values(),
]

const arrows = computed(() => {
  const visible = new Set(sceneArrows(scene.value).map((arrow) => arrow.key))
  return ALL_ARROWS.map((arrow) => ({ ...arrow, d: arrowPath(arrow), visible: visible.has(arrow.key) }))
})

// ---------------------------------------------------------------------------
// Nodes, threads and tails
// ---------------------------------------------------------------------------

const nodes = computed(() =>
  PANELS.map((panel) => ({
    ...panel,
    hue: nodeHue(panel.node),
    slice: sliceBox(panel.node),
    closed: scene.value.localTails[panel.node] === null,
  })),
)

const threads = computed(() => {
  const { linked } = scene.value
  return (Object.keys(THREADS) as ThreadId[]).map((id) => {
    const master = id === MASTERS[0] || id === MASTERS[1]
    return {
      id,
      ...THREADS[id],
      master,
      predNull: master && !linked.includes(id as MasterId),
      holder: id === 'A1' && linked.includes('A1'),
    }
  })
})

const tails = computed(() =>
  ([0, 1] as const).map((node) => {
    const box = BOXES[`localTail${node}`]
    const isNull = scene.value.localTails[node] === null
    return { node, ...box, isNull, text: isNull ? 'NULL' : 'local tail' }
  }),
)

const globalTail = BOXES.globalTail
const dummy = BOXES.dummy
</script>

<template>
  <div class="splice-demo">
    <p :key="step" class="caption">{{ scene.caption }}</p>

    <div class="code">
      <div class="header">{{ codeHeader }}</div>
      <div v-for="line in codeLines" :key="line.text" class="line" :class="line.state">
        <code>{{ line.text }}</code>
        <span class="result" :class="{ 'is-visible': line.result !== null }">= {{ line.result }}</span>
      </div>
    </div>

    <svg
      class="stage"
      :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
      role="img"
      aria-label="Two cluster masters splicing their slices into the global queue"
    >
      <defs>
        <marker
          v-for="kind in ['pred', 'tail']"
          :id="`splice-arrow-${kind}`"
          :key="kind"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" :class="`marker-${kind}`" />
        </marker>
      </defs>

      <!-- NUMA nodes and their slices -->
      <g v-for="node in nodes" :key="`node-${node.node}`" :style="{ '--hue': node.hue }">
        <rect class="panel" :x="node.x" y="0" :width="PANEL_W" :height="PANEL_H" rx="18" />
        <text class="title" :x="node.x + 18" y="26">NUMA node {{ node.node }}</text>
        <g class="slice" :class="{ 'is-visible': node.closed }">
          <rect class="slice-box" :x="node.slice.x" :y="node.slice.y" :width="node.slice.w" :height="node.slice.h" rx="14" />
          <rect class="slice-pill" :x="node.slice.x + node.slice.w - 62" :y="node.slice.y - 9" width="48" height="18" rx="9" />
          <text class="slice-text" :x="node.slice.x + node.slice.w - 38" :y="node.slice.y + 4" text-anchor="middle">
            slice
          </text>
        </g>
      </g>

      <line class="interconnect" :x1="INTERCONNECT_X" :x2="INTERCONNECT_X" y1="12" :y2="PANEL_H" />

      <!-- Global queue -->
      <text class="title global-title" :x="LANE.x + 18" :y="LANE.y - 10">global queue</text>
      <rect class="lane" :x="LANE.x" :y="LANE.y" :width="LANE.w" :height="LANE.h" rx="18" />
      <g class="dummy">
        <rect :x="dummy.x - dummy.w / 2" :y="dummy.y - dummy.h / 2" :width="dummy.w" :height="dummy.h" rx="8" />
        <text :x="dummy.x" :y="dummy.y + 5" text-anchor="middle">dummy</text>
      </g>

      <!-- Pointers -->
      <path
        v-for="arrow in arrows"
        :key="arrow.key"
        class="arrow"
        :class="[arrow.kind, { 'is-visible': arrow.visible }]"
        :d="arrow.d"
        pathLength="1"
        :marker-end="`url(#splice-arrow-${arrow.kind})`"
      />

      <!-- Tails -->
      <g v-for="tail in tails" :key="`tail-${tail.node}`" class="tail" :class="{ 'is-null': tail.isNull }">
        <rect :x="tail.x - tail.w / 2" :y="tail.y - tail.h / 2" :width="tail.w" :height="tail.h" rx="6" />
        <text :x="tail.x" :y="tail.y + 5" text-anchor="middle">{{ tail.text }}</text>
      </g>
      <g class="tail">
        <rect
          :x="globalTail.x - globalTail.w / 2"
          :y="globalTail.y - globalTail.h / 2"
          :width="globalTail.w"
          :height="globalTail.h"
          rx="6"
        />
        <text :x="globalTail.x" :y="globalTail.y + 5" text-anchor="middle">global tail</text>
      </g>

      <!-- Threads -->
      <g
        v-for="thread in threads"
        :key="thread.id"
        :style="{ '--hue': nodeHue(thread.node), transform: `translate(${thread.x}px, ${THREAD_Y}px)` }"
      >
        <circle class="halo" :class="{ 'is-visible': thread.holder }" cx="0" cy="0" :r="R + 7" />
        <circle class="body" :class="{ master: thread.master }" cx="0" cy="0" :r="R" />
        <text class="label" :class="{ master: thread.master }" x="0" y="5" text-anchor="middle">
          {{ thread.id }}
        </text>
        <g v-if="thread.master" class="badge">
          <rect x="-54" :y="-R - 31" width="108" height="19" rx="9.5" />
          <text x="0" :y="-R - 17.5" text-anchor="middle">cluster master</text>
        </g>
        <text class="pred-null" :class="{ 'is-visible': thread.predNull }" x="0" :y="R + 20" text-anchor="middle">
          pred = NULL
        </text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.splice-demo {
  --slate: #475569;
  --amber: #d97706;
  --green: #1f9d55;

  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
}

.caption {
  min-height: 1.5em;
  max-width: 880px;
  margin: 0;
  font-size: 1rem;
  line-height: 1.5;
  animation: fade-in 350ms ease-out both;
}

/* Code ---------------------------------------------------------------------- */
.code {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 470px;
  padding: 0.4rem 0.75rem;
  border-radius: 10px;
  background: #1e293b;
  text-align: left;
}

.header {
  padding: 0 0.5rem;
  color: #94a3b8;
  font: italic 500 0.75rem/1.5 'Fira Code', ui-monospace, monospace;
}

.line {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1px 0.5rem;
  border-radius: 6px;
  transition:
    background-color 300ms,
    opacity 300ms;
}

.line code {
  padding: 0;
  background: none;
  color: #e2e8f0;
  font: 500 0.8rem/1.5 'Fira Code', ui-monospace, monospace;
  font-variant-ligatures: none;
  white-space: pre;
}

.line.pending {
  opacity: 0.45;
}

.line.running {
  background: rgb(217 119 6 / 0.35);
}

.result {
  min-width: 4.5rem;
  margin-left: auto;
  color: #fbbf24;
  font: 700 0.8rem/1.5 'Fira Code', ui-monospace, monospace;
  opacity: 0;
  transition: opacity 300ms;
}

.result.is-visible {
  opacity: 1;
}

/* Stage --------------------------------------------------------------------- */
.stage {
  width: 100%;
  max-height: 262px;
  overflow: visible;
}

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

.interconnect {
  stroke: rgb(0 0 0 / 0.18);
  stroke-width: 2;
  stroke-dasharray: 6 5;
}

.lane {
  fill: rgb(71 85 105 / 0.05);
  stroke: rgb(71 85 105 / 0.3);
  stroke-width: 1.5;
}

.dummy rect {
  fill: white;
  stroke: var(--slate);
  stroke-width: 2;
}

.dummy text {
  fill: var(--slate);
  font: 700 13px/1 ui-monospace, monospace;
}

.slice {
  opacity: 0;
  transition: opacity 400ms;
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

/* Pointers: drawn in from their start, erased when they go away. */
.arrow {
  fill: none;
  stroke-width: 2.5;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  opacity: 0;
  transition:
    stroke-dashoffset 600ms ease-out,
    opacity 250ms;
}

.arrow.is-visible {
  stroke-dashoffset: 0;
  opacity: 1;
}

.arrow.pred {
  stroke: var(--slate);
}

.arrow.tail {
  stroke: var(--amber);
}

.marker-pred {
  fill: var(--slate);
}

.marker-tail {
  fill: var(--amber);
}

.tail rect {
  fill: var(--amber);
  stroke: var(--amber);
  stroke-width: 1.5;
  transition: fill 300ms;
}

.tail text {
  fill: white;
  font: 700 13px/1 ui-monospace, monospace;
  transition: fill 300ms;
}

.tail.is-null rect {
  fill: white;
  stroke: var(--slate);
  stroke-dasharray: 5 4;
}

.tail.is-null text {
  fill: var(--slate);
}

/* Threads ------------------------------------------------------------------- */
.body {
  fill: white;
  stroke: hsl(var(--hue) 60% 55%);
  stroke-width: 2.5;
}

.body.master {
  fill: hsl(var(--hue) 70% 55%);
}

.label {
  fill: hsl(var(--hue) 55% 40%);
  font: 700 14px/1 ui-monospace, monospace;
}

.label.master {
  fill: white;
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

.badge rect {
  fill: #1e293b;
}

.badge text {
  fill: white;
  font: 600 11px/1 ui-monospace, monospace;
}

.pred-null {
  fill: var(--slate);
  font: 600 11px/1 ui-monospace, monospace;
  opacity: 0;
  transition: opacity 300ms;
}

.pred-null.is-visible {
  opacity: 1;
}

/* Animations ---------------------------------------------------------------- */
@keyframes fade-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .caption {
    animation: none;
  }

  .line,
  .result,
  .slice,
  .arrow,
  .halo,
  .pred-null {
    transition: none;
  }
}
</style>
