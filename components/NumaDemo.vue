<script setup lang="ts">
import { computed } from 'vue'
import boardImage from '../images/numa.png'

/**
 * Step-driven animation of local vs. remote memory access on a NUMA machine.
 *
 *   0  motherboard only
 *   1  the four NUMA nodes (socket + local memory) are outlined
 *   2  P1 spawns on node 0
 *   3  P2 spawns on the far node (node 3)
 *   4  P1 reads node 0 memory: short, local path
 *   5  P2 reads the same memory: long, remote path
 */
const props = defineProps<{ step: number }>()

interface Point {
  x: number
  y: number
}

interface NumaNode {
  id: number
  /** Bounding box of the socket plus its memory banks, in image pixels. */
  box: { x: number; y: number; width: number; height: number }
}

interface Processor {
  label: string
  node: number
  position: Point
  color: string
  /** First step at which the processor exists. */
  appearsAt: number
}

// Coordinates below are in the 500x417 pixel space of numa.png.
const IMAGE_SIZE = { width: 500, height: 417 }

const LOCAL_COLOR = '#2563eb'
const REMOTE_COLOR = '#ea580c'

const nodes: NumaNode[] = [
  { id: 0, box: { x: 104, y: 48, width: 188, height: 180 } },
  { id: 1, box: { x: 296, y: 48, width: 198, height: 180 } },
  { id: 2, box: { x: 130, y: 232, width: 180, height: 180 } },
  { id: 3, box: { x: 322, y: 232, width: 174, height: 180 } },
]

const processors: Processor[] = [
  { label: 'P1', node: 0, position: { x: 245, y: 138 }, color: LOCAL_COLOR, appearsAt: 2 },
  { label: 'P2', node: 3, position: { x: 365, y: 318 }, color: REMOTE_COLOR, appearsAt: 3 },
]

/** Memory bank of node 0, the target of both accesses. */
const memoryTarget: Point = { x: 158, y: 138 }

const localPath = 'M 231 138 L 158 138'
const remotePath = 'M 365 304 L 365 240 L 158 240 L 158 138'

/** Same ratio as the "~2x" label, so the animation matches the numbers. */
const LOCAL_DURATION = '1s'
const REMOTE_DURATION = '2s'

const CHIP_SIZE = 28

const captions = [
  'Each CPU socket has its own memory banks.',
  'A socket and its local memory form a NUMA node.',
  'A processor runs on Node 0.',
  'Another one runs on a far away node.',
  'P1 reads memory of its own node: a short, local access.',
  'P2 reads the same memory: the request crosses the interconnect and takes longer.',
]

const caption = computed(() => captions[Math.min(props.step, captions.length - 1)])

const isNodeActive = (node: NumaNode) =>
  props.step >= 2 && processors.some((p) => p.node === node.id && props.step >= p.appearsAt)

const nodeColor = (node: NumaNode) =>
  node.id === 3 ? REMOTE_COLOR : LOCAL_COLOR

const visibleProcessors = computed(() =>
  processors.filter((p) => props.step >= p.appearsAt),
)
</script>

<template>
  <div class="numa-demo">
    <svg
      class="numa-demo__board"
      :viewBox="`0 0 ${IMAGE_SIZE.width} ${IMAGE_SIZE.height}`"
      role="img"
      aria-label="NUMA motherboard with four sockets, each next to its own memory banks"
    >
      <image
        :href="boardImage"
        :width="IMAGE_SIZE.width"
        :height="IMAGE_SIZE.height"
      />

      <!-- NUMA nodes -->
      <g v-if="step >= 1">
        <g
          v-for="node in nodes"
          :key="node.id"
          class="fade-in"
          :class="{ 'is-active': isNodeActive(node) }"
          :style="{
            '--node-color': isNodeActive(node) ? nodeColor(node) : '#475569',
            '--box-color': isNodeActive(node) ? nodeColor(node) : '#ffffff',
          }"
        >
          <rect
            class="node-box"
            :x="node.box.x"
            :y="node.box.y"
            :width="node.box.width"
            :height="node.box.height"
            rx="10"
          />
          <rect
            class="node-tag"
            :x="node.box.x + 6"
            :y="node.box.y + 6"
            width="58"
            height="18"
            rx="9"
          />
          <text
            class="node-tag__text"
            :x="node.box.x + 35"
            :y="node.box.y + 19"
            text-anchor="middle"
          >
            Node {{ node.id }}
          </text>
        </g>
      </g>

      <!-- Access paths -->
      <path
        v-if="step >= 4"
        class="access-path fade-in"
        :d="localPath"
        :stroke="LOCAL_COLOR"
      />
      <path
        v-if="step >= 5"
        class="access-path fade-in"
        :d="remotePath"
        :stroke="REMOTE_COLOR"
      />

      <circle
        v-if="step >= 4"
        class="fade-in"
        :cx="memoryTarget.x"
        :cy="memoryTarget.y"
        r="7"
        :fill="LOCAL_COLOR"
        stroke="white"
        stroke-width="2"
      />

      <!-- Request packets; SMIL restarts them whenever they are (re)mounted. -->
      <circle v-if="step >= 4" r="5" :fill="LOCAL_COLOR" stroke="white" stroke-width="1.5">
        <animateMotion :path="localPath" :dur="LOCAL_DURATION" repeatCount="indefinite" />
      </circle>
      <circle v-if="step >= 5" r="5" :fill="REMOTE_COLOR" stroke="white" stroke-width="1.5">
        <animateMotion :path="remotePath" :dur="REMOTE_DURATION" repeatCount="indefinite" />
      </circle>

      <!-- Processors -->
      <g
        v-for="processor in visibleProcessors"
        :key="processor.label"
        class="processor"
      >
        <rect
          :x="processor.position.x - CHIP_SIZE / 2"
          :y="processor.position.y - CHIP_SIZE / 2"
          :width="CHIP_SIZE"
          :height="CHIP_SIZE"
          rx="6"
          :fill="processor.color"
          stroke="white"
          stroke-width="2"
        />
        <text
          class="processor__label"
          :x="processor.position.x"
          :y="processor.position.y + 4"
          text-anchor="middle"
        >
          {{ processor.label }}
        </text>
      </g>
    </svg>

    <div class="numa-demo__panel">
      <Transition name="caption" mode="out-in">
        <p :key="step" class="numa-demo__caption">{{ caption }}</p>
      </Transition>

      <div class="latency" :class="{ 'is-visible': step >= 4 }">
        <div class="latency__row">
          <span class="latency__label">Local</span>
          <div class="latency__track">
            <div
              class="latency__bar"
              :style="{ width: step >= 4 ? '50%' : '0%', background: LOCAL_COLOR }"
            />
          </div>
          <span class="latency__value">1×</span>
        </div>
        <div class="latency__row">
          <span class="latency__label">Remote</span>
          <div class="latency__track">
            <div
              class="latency__bar"
              :style="{ width: step >= 5 ? '100%' : '0%', background: REMOTE_COLOR }"
            />
          </div>
          <span class="latency__value">~2×</span>
        </div>
        <p class="latency__note">Relative latency, illustrative. The real ratio depends on the machine.</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.numa-demo {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 2rem;
}

.numa-demo__board {
  width: 460px;
  border-radius: 0.5rem;
  box-shadow: 0 4px 16px rgb(15 23 42 / 0.15);
}

.numa-demo__panel {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  min-height: 12rem;
}

.numa-demo__caption {
  margin: 0;
  font-size: 1.15rem;
  line-height: 1.4;
}

/* SVG pieces */
.node-box {
  fill: var(--box-color);
  fill-opacity: 0.08;
  stroke: var(--box-color);
  stroke-width: 2.5;
  stroke-dasharray: 6 4;
  transition: stroke 0.4s, fill 0.4s;
}

.is-active .node-box {
  fill-opacity: 0.18;
  stroke-dasharray: none;
}

.node-tag {
  fill: var(--node-color);
  transition: fill 0.4s;
}

.node-tag__text {
  fill: white;
  font-size: 11px;
  font-weight: 600;
}

.access-path {
  fill: none;
  stroke-width: 3;
  stroke-dasharray: 5 5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.processor {
  animation: pop 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
  transform-box: fill-box;
  transform-origin: center;
}

.processor__label {
  fill: white;
  font-size: 11px;
  font-weight: 700;
}

.fade-in {
  animation: fade-in 0.5s ease-out backwards;
}

@keyframes pop {
  from {
    opacity: 0;
    transform: scale(0) translateY(-24px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
}

/* Caption transition */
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

/* Latency comparison */
.latency {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  opacity: 0;
  transition: opacity 0.4s;
}

.latency.is-visible {
  opacity: 1;
}

.latency__row {
  display: grid;
  grid-template-columns: 4.5rem 1fr 2.5rem;
  align-items: center;
  gap: 0.75rem;
}

.latency__label {
  font-weight: 600;
}

.latency__track {
  height: 1.1rem;
  border-radius: 0.55rem;
  background: rgb(148 163 184 / 0.25);
  overflow: hidden;
}

.latency__bar {
  height: 100%;
  border-radius: inherit;
  transition: width 1s ease-out;
}

.latency__value {
  font-weight: 700;
}

.latency__note {
  margin: 0;
  font-size: 0.7rem;
  opacity: 0.55;
}
</style>
