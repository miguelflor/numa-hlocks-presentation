<script setup lang="ts">
import { computed } from 'vue'
import FlowArrow from './FlowArrow.vue'
import Cpu from './Cpu.vue'
import NumaStage from './NumaStage.vue'
import { SCENES, THREADS, nodeHue } from './numaModel'

/**
 * A CLH queue laid over a NUMA machine. Threads never move; the arrows show
 * who hands the lock to whom, and red arrows cross the interconnect.
 *
 * Click 0: threads alone. Click 1: arrival-order queue. Click 2: the queue
 * regrouped by node; the old arrows erase before the new ones draw in.
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const ARROW_STAGGER_MS = 150
/** Slightly longer than FlowArrow's erase, so old and new arrows never overlap. */
const ERASE_MS = 400

const step = computed(() => Math.max(0, Math.min(Math.trunc(props.step), SCENES.length - 1)))
const scene = computed(() => SCENES[step.value])
const previousHadArrows = computed(() => (SCENES[step.value - 1]?.order.length ?? 0) > 1)

/** One arrow per pair of neighbours in line: lock passes from -> to. */
const arrows = computed(() => {
  const { order } = scene.value
  const baseDelay = previousHadArrows.value ? ERASE_MS : 0
  return order.slice(1).map((to, index) => {
    const from = order[index]
    return {
      key: `${from}-${to}`,
      from: THREADS[from].position,
      to: THREADS[to].position,
      remote: THREADS[from].node !== THREADS[to].node,
      delay: baseDelay + index * ARROW_STAGGER_MS,
    }
  })
})
</script>

<template>
  <div class="numa-queue">
    <p :key="step" class="caption">{{ scene.caption }}</p>

    <NumaStage>
      <TransitionGroup name="arrow">
        <FlowArrow
          v-for="arrow in arrows"
          :key="arrow.key"
          :from="arrow.from"
          :to="arrow.to"
          :tone="arrow.remote ? 'remote' : 'neutral'"
          :delay="arrow.delay"
          :start-inset="42"
          :end-inset="48"
        />
      </TransitionGroup>

      <Cpu
        v-for="thread in THREADS"
        :key="thread.label"
        :label="thread.label"
        :hue="nodeHue(thread.node)"
        :x="thread.position.x"
        :y="thread.position.y"
      />
    </NumaStage>
  </div>
</template>

<style scoped>
.numa-queue {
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
}
</style>
