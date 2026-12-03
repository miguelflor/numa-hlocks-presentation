<script setup lang="ts">
import { computed } from 'vue'
import { CCD_COUNT, CORES_PER_CCD } from './lockResults'
import { nodeHue } from './numaModel'

/**
 * Structure of an HMCS lock on the two-socket EPYC 7343: one lock per level of
 * locality, as a tree. A thread takes the lock of its CCD first, then the ones
 * above it. The tree is built from the bottom up. `clicks: 3`:
 *   0  The cores, grouped by CCD and by socket.
 *   1  One lock per CCD.
 *   2  One lock per socket.
 *   3  One lock for the whole machine.
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

// ---------------------------------------------------------------------------
// Geometry, in SVG user units
// ---------------------------------------------------------------------------

const VIEW_W = 920
const VIEW_H = 420

const SOCKETS = 2
const CCD_W = 92
const CCD_GAP = 10
const SOCKET_GAP = 44
const SOCKET_W = CCD_COUNT * CCD_W + (CCD_COUNT - 1) * CCD_GAP
const TREE_X = (VIEW_W - (SOCKETS * SOCKET_W + (SOCKETS - 1) * SOCKET_GAP)) / 2

/** Top edge and size of each row of the tree. */
const ROOT = { y: 16, w: 220, h: 48 }
const SOCKET = { y: 120, w: 180, h: 46 }
const CCD_LOCK = { y: 226, w: CCD_W - 8, h: 40 }
const CCD_BOX = { y: 316, h: 76 }
const CORE_R = 7
const CORE_DY = CCD_BOX.h / 2

/** Where each level appears, as the click that shows it. */
const LEVEL = { cores: 0, ccd: 1, socket: 2, root: 3 } as const

const socketLeft = (socket: number) => TREE_X + socket * (SOCKET_W + SOCKET_GAP)

const rootCentre = VIEW_W / 2

const sockets = Array.from({ length: SOCKETS }, (_, socket) => ({
  socket,
  hue: nodeHue(socket),
  cx: socketLeft(socket) + SOCKET_W / 2,
}))

const ccds = sockets.flatMap(({ socket, hue }) =>
  Array.from({ length: CCD_COUNT }, (_, index) => {
    const left = socketLeft(socket) + index * (CCD_W + CCD_GAP)
    const coreGap = CCD_W / CORES_PER_CCD
    return {
      key: `${socket}-${index}`,
      socket,
      hue,
      left,
      cx: left + CCD_W / 2,
      cores: Array.from({ length: CORES_PER_CCD }, (_, core) => left + coreGap * (core + 0.5)),
    }
  }),
)

/** A line from the bottom-centre of a parent to the top-centre of a child, bending halfway. */
function link(fromX: number, fromY: number, toX: number, toY: number): string {
  const middle = (fromY + toY) / 2
  return `M ${fromX} ${fromY} V ${middle} H ${toX} V ${toY}`
}

const links = {
  root: sockets.map(s => ({ key: s.socket, hue: s.hue, d: link(rootCentre, ROOT.y + ROOT.h, s.cx, SOCKET.y) })),
  socket: ccds.map(c => ({
    key: c.key,
    hue: c.hue,
    d: link(sockets[c.socket].cx, SOCKET.y + SOCKET.h, c.cx, CCD_LOCK.y),
  })),
  ccd: ccds.map(c => ({ key: c.key, hue: c.hue, d: link(c.cx, CCD_LOCK.y + CCD_LOCK.h, c.cx, CCD_BOX.y) })),
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const step = computed(() => Math.max(0, Math.min(Math.trunc(props.step), LEVEL.root)))
const reached = (level: number) => step.value >= level
</script>

<template>
  <div class="hmcs-tree">
    <svg
      :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
      role="img"
      aria-label="HMCS lock tree: one lock for the machine, one per socket and one per CCD, above the cores"
    >
      <!-- Links ------------------------------------------------------------->
      <g class="links">
        <path
          v-for="l in links.ccd"
          :key="`ccd-${l.key}`"
          class="link level"
          :class="{ on: reached(LEVEL.ccd) }"
          :style="{ '--hue': l.hue }"
          :d="l.d"
        />
        <path
          v-for="l in links.socket"
          :key="`socket-${l.key}`"
          class="link level"
          :class="{ on: reached(LEVEL.socket) }"
          :style="{ '--hue': l.hue }"
          :d="l.d"
        />
        <path
          v-for="l in links.root"
          :key="`root-${l.key}`"
          class="link level"
          :class="{ on: reached(LEVEL.root) }"
          :style="{ '--hue': l.hue }"
          :d="l.d"
        />
      </g>

      <!-- Cores, grouped by CCD ---------------------------------------------->
      <g
        v-for="c in ccds"
        :key="`cores-${c.key}`"
        class="level on"
        :style="{ '--hue': c.hue }"
      >
        <rect class="ccd-box" :x="c.left" :y="CCD_BOX.y" :width="CCD_W" :height="CCD_BOX.h" rx="10" />
        <circle
          v-for="(x, core) in c.cores"
          :key="core"
          class="core"
          :cx="x"
          :cy="CCD_BOX.y + CORE_DY"
          :r="CORE_R"
        />
      </g>

      <!-- CCD locks ---------------------------------------------------------->
      <g
        v-for="c in ccds"
        :key="`ccd-lock-${c.key}`"
        class="level lock"
        :class="{ on: reached(LEVEL.ccd) }"
        :style="{ '--hue': c.hue }"
      >
        <rect :x="c.cx - CCD_LOCK.w / 2" :y="CCD_LOCK.y" :width="CCD_LOCK.w" :height="CCD_LOCK.h" rx="8" />
        <text class="small" :x="c.cx" :y="CCD_LOCK.y + CCD_LOCK.h / 2" text-anchor="middle" dominant-baseline="central">
          CCD
        </text>
      </g>

      <!-- Socket locks ------------------------------------------------------->
      <g
        v-for="s in sockets"
        :key="`socket-lock-${s.socket}`"
        class="level lock"
        :class="{ on: reached(LEVEL.socket) }"
        :style="{ '--hue': s.hue }"
      >
        <rect :x="s.cx - SOCKET.w / 2" :y="SOCKET.y" :width="SOCKET.w" :height="SOCKET.h" rx="10" />
        <text :x="s.cx" :y="SOCKET.y + SOCKET.h / 2" text-anchor="middle" dominant-baseline="central">
          socket {{ s.socket }}
        </text>
      </g>

      <!-- Machine lock ------------------------------------------------------->
      <g class="level lock root" :class="{ on: reached(LEVEL.root) }">
        <rect :x="rootCentre - ROOT.w / 2" :y="ROOT.y" :width="ROOT.w" :height="ROOT.h" rx="12" />
        <text :x="rootCentre" :y="ROOT.y + ROOT.h / 2" text-anchor="middle" dominant-baseline="central">
          machine
        </text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.hmcs-tree {
  --ink: #1e293b;
  --slate: #475569;

  display: flex;
  justify-content: center;
}

svg {
  width: 100%;
  max-width: 920px;
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
}

/* Levels fade in from slightly below, so the tree seems to grow upwards. */
.level {
  opacity: 0;
  transform: translateY(14px);
  transition: opacity 500ms, transform 500ms;
}

.level.on {
  opacity: 1;
  transform: none;
}

/* Links ---------------------------------------------------------------------- */
.link {
  fill: none;
  stroke: hsl(var(--hue) 45% 55%);
  stroke-width: 3.5;
  stroke-linejoin: round;
}

/* Cores ---------------------------------------------------------------------- */
.ccd-box {
  fill: hsl(var(--hue) 70% 55% / 0.07);
  stroke: hsl(var(--hue) 60% 55% / 0.45);
  stroke-width: 2;
}

.core {
  fill: hsl(var(--hue) 60% 50%);
}

/* Locks ---------------------------------------------------------------------- */
.lock rect {
  fill: hsl(var(--hue) 70% 96%);
  stroke: hsl(var(--hue) 60% 50%);
  stroke-width: 3;
}

.lock text {
  fill: hsl(var(--hue) 55% 35%);
  font-size: 22px;
  font-weight: 700;
}

.lock text.small {
  font-size: 16px;
}

.lock.root rect {
  fill: #f1f5f9;
  stroke: var(--slate);
}

.lock.root text {
  fill: var(--ink);
  font-size: 24px;
}

@media (prefers-reduced-motion: reduce) {
  .level {
    transition: none;
  }
}
</style>
