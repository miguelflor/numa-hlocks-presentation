<script setup lang="ts">
import { computed } from 'vue'

/**
 * Click-driven animation of the CLH queue lock with four processes.
 *
 * The queue starts with a dummy node and a `tail` pointer aimed at it. Every
 * click advances exactly one stage, so the presenter controls the pace:
 *
 *   clicks 1..12   each process joins the queue (lock), 3 clicks apiece:
 *                    a. its node appears, flag raised
 *                    b. swap: tail points to the new node, the new node points
 *                       to the old tail
 *                    c. it spins on the flag of the node it points to
 *   clicks 13..20  each process leaves (unlock), 2 clicks apiece:
 *                    a. it lowers the flag of its node
 *                    b. its successor sees it and takes the lock
 *
 * Everything drawn is a pure function of `tick` (the current click), so
 * going back or jumping to any click always renders the right picture.
 * The slide must declare `clicks: 20`.
 */
const props = defineProps<{ step: number }>()

const PROCESS_COUNT = 4
const LOCK_STAGES = 3
const UNLOCK_STAGES = 2
/** From this process on, the creation and swap stages have no caption. */
const FIRST_SILENT_JOINER = 3

/** First tick (exclusive) of each process' lock and unlock stages. */
const lockBase = (i: number) => (i - 1) * LOCK_STAGES
const unlockBase = (i: number) => PROCESS_COUNT * LOCK_STAGES + (i - 1) * UNLOCK_STAGES

// Geometry, in SVG user units.
const MARGIN = 60
const NODE_W = 76
const NODE_H = 64
const NODE_GAP = 56
const NODE_TOP = 112
const FLAG_Y = 24
const PRED_Y = 50
const PROCESS_Y = 44
const PROCESS_R = 22
const TAIL_Y = 216
const VIEW_WIDTH = MARGIN * 2 + (PROCESS_COUNT + 1) * NODE_W + PROCESS_COUNT * NODE_GAP
const VIEW_HEIGHT = 256

const slotX = (slot: number) => MARGIN + slot * (NODE_W + NODE_GAP)
const slotCenter = (slot: number) => slotX(slot) + NODE_W / 2

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

const tick = computed(() => props.step)

const nodeCreated = (i: number) => tick.value >= lockBase(i) + 1
const swapped = (i: number) => tick.value >= lockBase(i) + 2
const queued = (i: number) => tick.value >= lockBase(i) + 3
const flagLowered = (i: number) => tick.value >= unlockBase(i) + 1
const lockPassed = (i: number) => tick.value >= unlockBase(i) + 2

// ---------------------------------------------------------------------------
// View model
// ---------------------------------------------------------------------------

type ProcessStatus = 'waiting' | 'spinning' | 'holding' | 'done'

interface ProcessView {
  id: number
  visible: boolean
  status: ProcessStatus
}

interface NodeView {
  slot: number
  visible: boolean
  /** Flag raised: the owner holds or still wants the lock. */
  raised: boolean
  /** A process is spinning on this node's flag. */
  watched: boolean
  /** The arrow to the predecessor is drawn. */
  linked: boolean
}

const slots = Array.from({ length: PROCESS_COUNT + 1 }, (_, slot) => slot)
const processIds = slots.slice(1)

const processes = computed<ProcessView[]>(() =>
  processIds.map((id) => {
    let status: ProcessStatus = 'waiting'
    if (flagLowered(id)) status = 'done'
    else if (queued(id) && (id === 1 || lockPassed(id - 1))) status = 'holding'
    else if (queued(id)) status = 'spinning'

    return { id, visible: nodeCreated(id), status }
  }),
)

const nodes = computed<NodeView[]>(() =>
  slots.map((slot) => ({
    slot,
    visible: slot === 0 || nodeCreated(slot),
    raised: slot > 0 && nodeCreated(slot) && !flagLowered(slot),
    watched: processes.value.some((p) => p.status === 'spinning' && p.id - 1 === slot),
    linked: slot > 0 && swapped(slot),
  })),
)

/** The node `tail` points to: the last one that went through the swap. */
const tailSlot = computed(() => processIds.filter(swapped).length)

/** The swap is the second stage of every lock step. */
const isSwapping = computed(
  () => tick.value < unlockBase(1) && tick.value % LOCK_STAGES === 2,
)

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

/** Curve from process `i` to the flag of the node just before its own. */
function spinPath(i: number): string {
  const startX = slotCenter(i) - PROCESS_R
  const endX = slotX(i - 1) + NODE_W + 3
  const endY = NODE_TOP + FLAG_Y
  return `M ${startX} ${PROCESS_Y} C ${startX - 34} ${PROCESS_Y}, ${endX + 30} ${endY - 20}, ${endX} ${endY}`
}

const flagPath = 'M 30 12 L 58 22 L 30 32 Z'

// ---------------------------------------------------------------------------
// Caption
// ---------------------------------------------------------------------------

const caption = computed(() => {
  const now = tick.value
  if (now === 0) return 'The tail points to a dummy node.'

  if (now <= unlockBase(1)) {
    const joiner = Math.ceil(now / LOCK_STAGES)
    const stage = now - lockBase(joiner)
    // Creation and swap are explained for the first joiners only; after that
    // the audience knows the pattern and the presenter clicks through them.
    if (stage < LOCK_STAGES && joiner >= FIRST_SILENT_JOINER) return ''
    if (stage === 1) return `P${joiner} creates its node.`
    if (stage === 2) {
      return `Swap: the tail now points to P${joiner}'s node, and P${joiner}'s node points to the old tail.`
    }
    return joiner === 1
      ? 'The dummy flag is green, so P1 takes the lock.'
      : `P${joiner} spins on the flag of P${joiner - 1}'s node.`
  }

  const releaser = Math.ceil((now - unlockBase(1)) / UNLOCK_STAGES)
  const stage = now - unlockBase(releaser)
  if (stage === 1) return `P${releaser} unlocks: its flag turns green.`
  return releaser < PROCESS_COUNT
    ? `P${releaser + 1} sees the green flag and takes the lock.`
    : 'No one is waiting: the lock is free.'
})
</script>

<template>
  <div class="clh-demo">
    <svg
      class="clh-demo__stage"
      :viewBox="`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`"
      role="img"
      aria-label="CLH queue lock with four processes"
    >
      <defs>
        <marker id="clh-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#475569" />
        </marker>
        <marker id="clh-arrow-spin" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#d97706" />
        </marker>
      </defs>

      <!-- Nodes -->
      <g v-for="node in nodes" :key="node.slot">
        <rect
          v-if="node.slot > 0"
          class="slot"
          :class="{ 'is-hidden': node.visible }"
          :x="slotX(node.slot)"
          :y="NODE_TOP"
          :width="NODE_W"
          :height="NODE_H"
          rx="8"
        />

        <g :transform="`translate(${slotX(node.slot)} ${NODE_TOP})`">
          <g class="node" :class="{ 'is-visible': node.visible }">
            <rect class="node__box" :width="NODE_W" :height="NODE_H" rx="8" />
            <line class="node__pole" x1="30" y1="12" x2="30" y2="46" />
            <path
              class="flag"
              :class="{ 'is-raised': node.raised, 'is-watched': node.watched }"
              :d="flagPath"
            />
          </g>
        </g>

        <text
          v-if="node.slot === 0"
          class="dummy-label"
          :x="slotCenter(0)"
          :y="NODE_TOP - 10"
          text-anchor="middle"
        >
          dummy
        </text>

        <!-- Arrow from this node to its predecessor, drawn out by the swap -->
        <g
          v-if="node.slot > 0"
          class="pred"
          :class="{ 'is-visible': node.linked }"
          :style="{ transformOrigin: `${slotX(node.slot)}px ${NODE_TOP + PRED_Y}px` }"
        >
          <line
            :x1="slotX(node.slot)"
            :x2="slotX(node.slot - 1) + NODE_W + 4"
            :y1="NODE_TOP + PRED_Y"
            :y2="NODE_TOP + PRED_Y"
            marker-end="url(#clh-arrow)"
          />
        </g>
      </g>

      <!-- Spinning: each waiter polls the flag of the node before its own -->
      <path
        v-for="process in processes.filter((p) => p.id > 1)"
        :key="`spin-${process.id}`"
        class="spin"
        :class="{ 'is-visible': process.status === 'spinning' }"
        :d="spinPath(process.id)"
        marker-end="url(#clh-arrow-spin)"
      />

      <!-- tail pointer -->
      <g class="tail" :style="{ transform: `translateX(${slotCenter(tailSlot)}px)` }">
        <line
          class="tail__line"
          x1="0"
          x2="0"
          :y1="TAIL_Y"
          :y2="NODE_TOP + NODE_H + 4"
          marker-end="url(#clh-arrow)"
        />
        <rect class="tail__box" :class="{ 'is-swapping': isSwapping }" x="-32" :y="TAIL_Y" width="64" height="30" rx="6" />
        <text class="tail__text" x="0" :y="TAIL_Y + 20" text-anchor="middle">tail</text>
      </g>

      <!-- Processes, each one above its own node -->
      <g
        v-for="process in processes"
        :key="process.id"
        class="process"
        :class="[`is-${process.status}`, { 'is-visible': process.visible }]"
        :style="{ transform: `translateX(${slotCenter(process.id)}px)` }"
      >
        <line
          class="process__link"
          x1="0"
          x2="0"
          :y1="PROCESS_Y + PROCESS_R"
          :y2="NODE_TOP - 2"
        />
        <circle class="process__ring" cx="0" :cy="PROCESS_Y" :r="PROCESS_R + 6" />
        <circle class="process__body" cx="0" :cy="PROCESS_Y" :r="PROCESS_R" />
        <text class="process__label" x="0" :y="PROCESS_Y + 5" text-anchor="middle">P{{ process.id }}</text>
        <text class="process__status" x="0" y="8" text-anchor="middle">
          {{ process.status === 'holding' ? 'has the lock' : '' }}
        </text>
      </g>
    </svg>

    <Transition name="caption" mode="out-in">
      <p :key="caption" class="clh-demo__caption">{{ caption }}</p>
    </Transition>
  </div>
</template>

<style scoped>
.clh-demo {
  --slate: #475569;
  --amber: #d97706;
  --green: #16a34a;
  --red: #dc2626;
  --blue: #2563eb;

  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.clh-demo__stage {
  width: 100%;
  overflow: visible;
}

/* Nodes ------------------------------------------------------------------ */
.slot {
  fill: none;
  stroke: #cbd5e1;
  stroke-width: 1.5;
  stroke-dasharray: 5 4;
  transition: opacity 0.4s;
}

.slot.is-hidden {
  opacity: 0;
}

.node {
  opacity: 0;
  transform: translateY(-18px);
  transition: opacity 0.5s, transform 0.5s cubic-bezier(0.34, 1.4, 0.64, 1);
}

.node.is-visible {
  opacity: 1;
  transform: none;
}

.node__box {
  fill: white;
  stroke: var(--slate);
  stroke-width: 2.5;
}

.node__pole {
  stroke: var(--slate);
  stroke-width: 3;
  stroke-linecap: round;
}

.flag {
  fill: var(--green);
  stroke: transparent;
  stroke-width: 3;
  stroke-linejoin: round;
  transition: fill 0.4s;
}

.flag.is-raised {
  fill: var(--red);
}

.flag.is-watched {
  stroke: var(--amber);
  animation: watched 0.9s ease-in-out infinite;
}

.dummy-label {
  fill: var(--slate);
  font-size: 13px;
  font-weight: 600;
}

/* Pointers --------------------------------------------------------------- */
.pred {
  opacity: 0;
  transform: scaleX(0);
  transition: opacity 0.3s, transform 0.7s ease-out;
}

.pred.is-visible {
  opacity: 1;
  transform: none;
}

.pred line {
  stroke: var(--slate);
  stroke-width: 2.5;
}

.spin {
  fill: none;
  stroke: var(--amber);
  stroke-width: 3;
  stroke-dasharray: 7 6;
  opacity: 0;
  transition: opacity 0.4s;
  animation: flow 0.5s linear infinite;
}

.spin.is-visible {
  opacity: 1;
}

/* Tail ------------------------------------------------------------------- */
.tail {
  transition: transform 0.8s cubic-bezier(0.65, 0, 0.35, 1);
}

.tail__line {
  stroke: var(--slate);
  stroke-width: 2.5;
}

.tail__box {
  fill: var(--slate);
  transition: fill 0.3s;
}

.tail__box.is-swapping {
  fill: var(--amber);
}

.tail__text {
  fill: white;
  font-size: 14px;
  font-weight: 700;
}

/* Processes -------------------------------------------------------------- */
.process {
  opacity: 0;
  transition: opacity 0.5s;
}

.process.is-visible {
  opacity: 1;
}

.process__link {
  stroke: #cbd5e1;
  stroke-width: 2;
}

.process__body {
  fill: #94a3b8;
  stroke: white;
  stroke-width: 2.5;
  transition: fill 0.4s;
}

.process__label {
  fill: white;
  font-size: 15px;
  font-weight: 700;
}

.process__status {
  fill: var(--green);
  font-size: 12px;
  font-weight: 700;
}

.process__ring {
  fill: none;
  stroke: var(--amber);
  stroke-width: 2.5;
  stroke-dasharray: 8 6;
  opacity: 0;
  transform-box: fill-box;
  transform-origin: center;
  transition: opacity 0.3s;
}

.process.is-spinning .process__body {
  fill: var(--amber);
}

.process.is-spinning .process__ring {
  opacity: 1;
  animation: rotate 1.2s linear infinite;
}

.process.is-holding .process__body {
  fill: var(--green);
}

.process.is-done {
  opacity: 0.35;
}

/* Caption ---------------------------------------------------------------- */
.clh-demo__caption {
  min-height: 2.2rem;
  margin: 0;
  font-size: 1.3rem;
  text-align: center;
}

.caption-enter-active,
.caption-leave-active {
  transition: opacity 0.25s, transform 0.25s;
}

.caption-enter-from {
  opacity: 0;
  transform: translateY(8px);
}

.caption-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

/* Animations ------------------------------------------------------------- */
@keyframes flow {
  to {
    stroke-dashoffset: -13;
  }
}

@keyframes rotate {
  to {
    transform: rotate(360deg);
  }
}

@keyframes watched {
  50% {
    stroke-width: 6;
    stroke-opacity: 0.4;
  }
}
</style>
