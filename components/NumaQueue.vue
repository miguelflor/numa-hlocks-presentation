<script setup lang="ts">
import { computed } from 'vue'
import FlowArrow from './FlowArrow.vue'
import Cpu from './Cpu.vue'
import NumaStage from './NumaStage.vue'
import { GROUPED, PROBLEM, THREADS, nodeHue } from './numaModel'

/**
 * A CLH queue laid over a NUMA machine. Threads never move; the arrows show
 * who hands the lock to whom, and red arrows cross the interconnect.
 *
 * `variant="problem"`: the queue follows arrival order (4 clicks).
 * `variant="grouped"`: the queue is regrouped by node (4 clicks).
 */
const props = withDefaults(
  defineProps<{ variant: 'problem' | 'grouped'; step?: number }>(),
  { step: 0 },
)

const SCENARIOS = { problem: PROBLEM, grouped: GROUPED }
const ARROW_STAGGER_MS = 150
const HALO = 84

const snapshots = computed(() => SCENARIOS[props.variant])
const step = computed(() =>
  Math.max(0, Math.min(Math.trunc(props.step), snapshots.value.length - 1)),
)
const snapshot = computed(() => snapshots.value[step.value])

/** One arrow per pair of neighbours in line: lock passes from -> to. */
const arrows = computed(() => {
  const { order } = snapshot.value
  return order.slice(1).map((to, index) => {
    const from = order[index]
    return {
      key: `${from}-${to}`,
      from: THREADS[from].position,
      to: THREADS[to].position,
      remote: THREADS[from].node !== THREADS[to].node,
      delay: index * ARROW_STAGGER_MS,
    }
  })
})

const halo = computed(() => {
  const { holder } = snapshot.value
  const position = THREADS[holder ?? 0].position
  return {
    visible: holder !== null,
    transform: `translate(${position.x - HALO / 2}px, ${position.y - HALO / 2}px)`,
  }
})
</script>

<template>
  <div class="numa-queue">
    <p :key="step" class="caption">{{ snapshot.caption }}</p>
    <p class="counter" :class="{ visible: snapshot.handoffs > 0 }">
      remote handoffs <strong>{{ snapshot.remote }}</strong> of {{ snapshot.handoffs }}
    </p>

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

      <span
        class="halo"
        :class="{ visible: halo.visible }"
        :style="{ transform: halo.transform, width: `${HALO}px`, height: `${HALO}px` }"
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

.counter {
  margin: 0;
  font: 500 0.9rem/1 ui-monospace, monospace;
  opacity: 0;
  transition: opacity 300ms;
}

.counter.visible {
  opacity: 0.75;
}

/* The lock itself: a green ring that travels along the arrows. */
.halo {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: border-box;
  border: 4px solid #1f9d55;
  border-radius: 50%;
  box-shadow: 0 0 18px rgb(31 157 85 / 0.4);
  opacity: 0;
  transition:
    transform 800ms cubic-bezier(0.65, 0, 0.35, 1),
    opacity 300ms;
  pointer-events: none;
}

.halo.visible {
  opacity: 1;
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

  .halo,
  .counter {
    transition: none;
  }
}
</style>
