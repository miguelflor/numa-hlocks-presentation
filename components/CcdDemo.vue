<script setup lang="ts">
import { computed } from 'vue'
import { CCD_COUNT, CORES_PER_CCD } from './lockResults'

/**
 * Inside one AMD EPYC 7343 socket: what HCLH assumes vs. its real topology.
 *
 *   0  "What HCLH assumes": 16 cores around one shared 128 MB L3.
 *   1  "What it really is": the L3 splits into four 32 MB slices and the cores
 *      regroup into 4 CCDs of 4 cores, linked by the I/O die.
 *   2  The camera zooms into the top CCDs; the bottom ones fade back.
 *   3  A core reads its own CCD's L3 slice: short, local path.
 *   4  The same core reads another CCD's slice: through the I/O die, slower.
 *
 * Cores and slices keep their size in both layouts and only move, so the
 * regrouping is a CSS transform transition.
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

// ---------------------------------------------------------------------------
// Geometry, in SVG user units
// ---------------------------------------------------------------------------

const VIEW_W = 920
const VIEW_H = 460
const LABEL_Y = 36

const CORE = 36
const CORE_COUNT = CORES_PER_CCD * CCD_COUNT
const SLICE = { w: 174, h: 46 }

const CCD = { w: 200, h: 150, gap: 30 }
const IO_DIE_W = 140
const PKG_PAD = 20
const PKG = {
  x: (VIEW_W - (2 * CCD.w + 2 * CCD.gap + IO_DIE_W + 2 * PKG_PAD)) / 2,
  y: 70,
  w: 2 * CCD.w + 2 * CCD.gap + IO_DIE_W + 2 * PKG_PAD,
  h: 2 * CCD.h + CCD.gap + 2 * PKG_PAD,
}
const IO_DIE = {
  x: PKG.x + PKG_PAD + CCD.w + CCD.gap,
  y: PKG.y + PKG_PAD + 40,
  w: IO_DIE_W,
  h: 2 * CCD.h + CCD.gap - 80,
}

/** Inside a CCD: its label, then the row of cores, then its L3 slice. */
const CCD_LABEL = { dx: 12, dy: 22 }
const CORES_DY = 36
const CORE_GAP = (SLICE.w - CORES_PER_CCD * CORE) / (CORES_PER_CCD - 1)
const SLICE_DY = CORES_DY + CORE + 18
const INSET_X = (CCD.w - SLICE.w) / 2

/** CCDs 0, 1 on the left of the I/O die, 2, 3 on the right; even ones on top. */
const ccdColumn = (k: number) => Math.floor(k / 2)
const ccdRow = (k: number) => k % 2
const ccdBoxes = Array.from({ length: CCD_COUNT }, (_, k) => ({
  x: PKG.x + PKG_PAD + ccdColumn(k) * (CCD.w + CCD.gap + IO_DIE_W + CCD.gap),
  y: PKG.y + PKG_PAD + ccdRow(k) * (CCD.h + CCD.gap),
}))

/** Assumed layout: the four slices tile one big L3, with a row of 8 cores above and below. */
const BIG_L3 = {
  x: VIEW_W / 2 - SLICE.w,
  y: PKG.y + PKG.h / 2 - SLICE.h,
  w: 2 * SLICE.w,
  h: 2 * SLICE.h,
}
const SHARED_ROW = CORE_COUNT / 2
const SHARED_GAP = (BIG_L3.w - SHARED_ROW * CORE) / (SHARED_ROW - 1)
const SHARED_ROW_GAP = 20

interface Point {
  x: number
  y: number
}

const slices = Array.from({ length: CCD_COUNT }, (_, k) => ({
  ccd: k,
  shared: { x: BIG_L3.x + ccdColumn(k) * SLICE.w, y: BIG_L3.y + ccdRow(k) * SLICE.h },
  split: { x: ccdBoxes[k].x + INSET_X, y: ccdBoxes[k].y + SLICE_DY },
}))

const cores = Array.from({ length: CORE_COUNT }, (_, i) => {
  const ccd = Math.floor(i / CORES_PER_CCD)
  const j = i % CORES_PER_CCD
  // Top CCDs fill the top row, bottom CCDs the bottom row, so each core moves straight out.
  const slot = ccdColumn(ccd) * CORES_PER_CCD + j
  const sharedY = ccdRow(ccd) === 0 ? BIG_L3.y - SHARED_ROW_GAP - CORE : BIG_L3.y + BIG_L3.h + SHARED_ROW_GAP
  return {
    id: i,
    ccd,
    shared: { x: BIG_L3.x + slot * (CORE + SHARED_GAP), y: sharedY },
    split: { x: ccdBoxes[ccd].x + INSET_X + j * (CORE + CORE_GAP), y: ccdBoxes[ccd].y + CORES_DY },
  }
})

/** Infinity Fabric links run level with the gap between cores and slice. */
const LINK_DY = CORES_DY + CORE + 9
const links = ccdBoxes.map((box, k) => {
  const y = box.y + LINK_DY
  return ccdColumn(k) === 0
    ? { x1: box.x + CCD.w, x2: IO_DIE.x, y }
    : { x1: IO_DIE.x + IO_DIE.w, x2: box.x, y }
})

/** The reading core, and the slices it reads from. */
const READER = cores[0]
const LOCAL_CCD = 0
const REMOTE_CCD = 2
const readerBottom = { x: READER.split.x + CORE / 2, y: READER.split.y + CORE }
/** Packets end under the first core of a CCD, clear of the slice label. */
const sliceEntry = (k: number) => ({
  x: slices[k].split.x + CORE / 2,
  y: slices[k].split.y + SLICE.h / 2,
})
const localPath = `M ${readerBottom.x} ${readerBottom.y} V ${sliceEntry(LOCAL_CCD).y}`
const remotePath = `M ${readerBottom.x} ${readerBottom.y} V ${ccdBoxes[0].y + LINK_DY} H ${sliceEntry(REMOTE_CCD).x} V ${sliceEntry(REMOTE_CCD).y}`

/** Zoom target: the top row of CCDs and the I/O die between them. */
const ZOOM_BOX = { x: PKG.x + 10, y: PKG.y + 10, w: PKG.w - 20, h: CCD.h + 2 * PKG_PAD - 10 }
const VIEWPORT = { x: 10, y: LABEL_Y + 36, w: VIEW_W - 20, h: VIEW_H - LABEL_Y - 46 }
const ZOOM = Math.min(VIEWPORT.w / ZOOM_BOX.w, VIEWPORT.h / ZOOM_BOX.h)

/** Same colours and timing as NumaDemo: remote takes twice as long. */
const LOCAL_COLOR = '#2563eb'
const REMOTE_COLOR = '#ea580c'
const LOCAL_DURATION = '1s'
const REMOTE_DURATION = '2s'
const CCD_HUES = [215, 160, 35, 280] as const

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const isSplit = computed(() => props.step >= 1)
const isZoomed = computed(() => props.step >= 2)
const showLocal = computed(() => props.step >= 3)
const showRemote = computed(() => props.step >= 4)

const cameraStyle = computed(() => {
  if (!isZoomed.value)
    return { transform: 'translate(0px, 0px) scale(1)' }
  const tx = VIEWPORT.x + VIEWPORT.w / 2 - ZOOM * (ZOOM_BOX.x + ZOOM_BOX.w / 2)
  // Zoom is limited by the width, so pin the box to the top instead of leaving a gap above it.
  const ty = VIEWPORT.y - ZOOM * ZOOM_BOX.y
  return { transform: `translate(${tx}px, ${ty}px) scale(${ZOOM})` }
})

const at = (p: Point) => ({ transform: `translate(${p.x}px, ${p.y}px)` })
const place = (item: { shared: Point, split: Point }) => at(isSplit.value ? item.split : item.shared)

/** Once zoomed, only the top CCDs stay in focus. */
const isDimmed = (ccd: number) => isZoomed.value && ccdRow(ccd) !== 0

const hueOf = (ccd: number) => (isSplit.value ? CCD_HUES[ccd] : 215)
</script>

<template>
  <div class="ccd-demo">
    <svg
      :viewBox="`0 0 ${VIEW_W} ${VIEW_H}`"
      role="img"
      aria-label="An AMD EPYC 7343: 16 cores that look like they share one L3 cache, but are grouped into 4 CCDs with their own L3 slice"
    >
      <text class="state-label" :class="{ 'is-visible': !isSplit }" :x="VIEW_W / 2" :y="LABEL_Y" text-anchor="middle">
        What HCLH assumes
      </text>
      <text class="state-label" :class="{ 'is-visible': isSplit }" :x="VIEW_W / 2" :y="LABEL_Y" text-anchor="middle">
        What it really is
      </text>

      <g class="camera" :style="cameraStyle">
        <!-- Package --------------------------------------------------------->
        <rect class="package" :x="PKG.x" :y="PKG.y" :width="PKG.w" :height="PKG.h" rx="14" />
        <text class="package-name" :x="PKG.x + PKG.w / 2" :y="PKG.y + PKG.h + 16" text-anchor="middle">
          AMD EPYC 7343
        </text>

        <!-- Real topology: CCDs, I/O die, Infinity Fabric ------------------->
        <g class="topology" :class="{ 'is-visible': isSplit }">
          <g
            v-for="(box, k) in ccdBoxes"
            :key="k"
            class="ccd"
            :class="{ 'is-dimmed': isDimmed(k) }"
            :style="{ '--hue': CCD_HUES[k] }"
          >
            <rect class="ccd-box" :x="box.x" :y="box.y" :width="CCD.w" :height="CCD.h" rx="10" />
            <text class="ccd-label" :x="box.x + CCD_LABEL.dx" :y="box.y + CCD_LABEL.dy">CCD {{ k }}</text>
          </g>
          <line
            v-for="(link, k) in links"
            :key="`link-${k}`"
            class="link"
            :class="{ 'is-dimmed': isDimmed(k) }"
            :x1="link.x1"
            :x2="link.x2"
            :y1="link.y"
            :y2="link.y"
          />
          <rect class="io-die" :x="IO_DIE.x" :y="IO_DIE.y" :width="IO_DIE.w" :height="IO_DIE.h" rx="10" />
          <text class="io-title" :x="IO_DIE.x + IO_DIE.w / 2" :y="IO_DIE.y + IO_DIE.h / 2" text-anchor="middle">
            I/O die
          </text>
          <text class="io-note" :x="IO_DIE.x + IO_DIE.w / 2" :y="IO_DIE.y + IO_DIE.h / 2 + 22" text-anchor="middle">
            Infinity Fabric
          </text>
        </g>

        <!-- L3: one shared cache that splits into per-CCD slices ------------->
        <g
          v-for="slice in slices"
          :key="`slice-${slice.ccd}`"
          class="mover slice"
          :class="{ 'is-split': isSplit, 'is-dimmed': isDimmed(slice.ccd) }"
          :style="{ ...place(slice), '--hue': hueOf(slice.ccd) }"
        >
          <rect :width="SLICE.w" :height="SLICE.h" rx="6" />
          <text class="slice-label" :x="SLICE.w / 2" :y="SLICE.h / 2" text-anchor="middle" dominant-baseline="middle">
            L3 · 32 MB
          </text>
        </g>
        <g class="shared-l3" :class="{ 'is-visible': !isSplit }">
          <rect :x="BIG_L3.x" :y="BIG_L3.y" :width="BIG_L3.w" :height="BIG_L3.h" rx="8" />
          <text :x="BIG_L3.x + BIG_L3.w / 2" :y="BIG_L3.y + BIG_L3.h / 2" text-anchor="middle" dominant-baseline="middle">
            L3 · 128 MB · shared
          </text>
        </g>

        <!-- Access paths, under the cores --------------------------------->
        <path v-if="showLocal" class="access-path fade-in" :d="localPath" :stroke="LOCAL_COLOR" />
        <path v-if="showRemote" class="access-path fade-in" :d="remotePath" :stroke="REMOTE_COLOR" />

        <!-- Cores ------------------------------------------------------------>
        <g
          v-for="core in cores"
          :key="core.id"
          class="mover core"
          :class="{ 'is-dimmed': isDimmed(core.ccd), 'is-reader': showLocal && core.id === READER.id }"
          :style="{ ...place(core), '--hue': hueOf(core.ccd) }"
        >
          <rect :width="CORE" :height="CORE" rx="7" />
        </g>

        <!-- Request packets; SMIL restarts them whenever they are (re)mounted. -->
        <circle v-if="showLocal" r="6" :fill="LOCAL_COLOR" stroke="white" stroke-width="2">
          <animateMotion :path="localPath" :dur="LOCAL_DURATION" repeatCount="indefinite" />
        </circle>
        <circle v-if="showRemote" r="6" :fill="REMOTE_COLOR" stroke="white" stroke-width="2">
          <animateMotion :path="remotePath" :dur="REMOTE_DURATION" repeatCount="indefinite" />
        </circle>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.ccd-demo {
  --ink: #1e293b;
  --slate: #475569;
  --move-ms: 900ms;

  display: flex;
  justify-content: center;
}

svg {
  width: 100%;
  max-width: 920px;
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
}

.state-label {
  fill: var(--ink);
  font-size: 26px;
  font-weight: 700;
  opacity: 0;
  transition: opacity 400ms;
}

.state-label.is-visible {
  opacity: 1;
  transition-delay: 200ms;
}

.camera {
  transform-box: view-box;
  transform-origin: 0 0;
  transition: transform var(--move-ms) cubic-bezier(0.65, 0, 0.35, 1);
}

/* Package and topology ------------------------------------------------------ */
.package {
  fill: #f8fafc;
  stroke: var(--slate);
  stroke-width: 2.5;
}

.package-name {
  fill: var(--slate);
  font: 600 13px 'Fira Code', ui-monospace, monospace;
}

.topology {
  opacity: 0;
  transition: opacity 400ms;
}

.topology.is-visible {
  opacity: 1;
  transition-delay: calc(var(--move-ms) * 0.6);
}

.ccd-box {
  fill: hsl(var(--hue) 80% 96%);
  stroke: hsl(var(--hue) 55% 50%);
  stroke-width: 2.5;
}

.ccd-label {
  fill: hsl(var(--hue) 55% 35%);
  font-size: 15px;
  font-weight: 700;
}

.link {
  stroke: var(--slate);
  stroke-width: 6;
  stroke-linecap: round;
}

.io-die {
  fill: #e2e8f0;
  stroke: var(--slate);
  stroke-width: 2.5;
}

.io-title {
  fill: var(--ink);
  font-size: 17px;
  font-weight: 700;
}

.io-note {
  fill: var(--slate);
  font-size: 13px;
}

/* Moving pieces --------------------------------------------------------------- */
.mover {
  transition:
    transform var(--move-ms) cubic-bezier(0.65, 0, 0.35, 1),
    opacity 400ms;
}

.slice rect {
  fill: hsl(var(--hue) 70% 86%);
  /* Tiled, the slices read as one cache; their own borders appear once apart. */
  stroke: hsl(var(--hue) 55% 50%);
  stroke-width: 2;
  stroke-opacity: 0;
  transition:
    fill 400ms,
    stroke-opacity 400ms;
}

.slice.is-split rect {
  stroke-opacity: 1;
}

.slice-label {
  fill: hsl(var(--hue) 55% 25%);
  font-size: 15px;
  font-weight: 700;
  opacity: 0;
  transition: opacity 300ms;
}

.slice.is-split .slice-label {
  opacity: 1;
  transition-delay: calc(var(--move-ms) * 0.7);
}

.shared-l3 {
  opacity: 0;
  transition: opacity 250ms;
}

.shared-l3.is-visible {
  opacity: 1;
}

.shared-l3 rect {
  /* Filled, so it also hides the seams between the tiled slices underneath. */
  fill: hsl(215 70% 86%);
  stroke: hsl(215 55% 50%);
  stroke-width: 2.5;
}

.shared-l3 text {
  fill: hsl(215 55% 25%);
  font-size: 20px;
  font-weight: 700;
}

.core rect {
  fill: white;
  stroke: hsl(var(--hue) 55% 50%);
  stroke-width: 2.5;
  transition:
    fill 300ms,
    stroke 400ms;
}

.core.is-reader rect {
  fill: #2563eb;
  stroke: #2563eb;
}

.is-dimmed {
  opacity: 0.25;
}

.access-path {
  fill: none;
  stroke-width: 3;
  stroke-dasharray: 5 5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.fade-in {
  animation: fade-in 0.5s ease-out backwards;
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .state-label,
  .camera,
  .topology,
  .mover,
  .slice rect,
  .slice-label,
  .shared-l3,
  .core rect {
    transition: none !important;
  }

  .fade-in {
    animation: none;
  }
}
</style>
