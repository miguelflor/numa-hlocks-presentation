<script setup lang="ts">
import { computed } from 'vue'
import type { Point } from './geometry'

/**
 * An arrow from one point to another that draws itself in and erases itself.
 * Meant as a child of `<TransitionGroup name="arrow">`.
 */
type Tone = 'neutral' | 'remote' | 'go'

const props = withDefaults(
  defineProps<{
    from: Point
    to: Point
    tone?: Tone
    /** Gap kept free at each end, in px. */
    startInset?: number
    endInset?: number
    /** Delay before the arrow starts drawing, in ms. */
    delay?: number
  }>(),
  { tone: 'neutral', startInset: 40, endInset: 46, delay: 0 },
)

const style = computed(() => {
  const dx = props.to.x - props.from.x
  const dy = props.to.y - props.from.y
  const distance = Math.hypot(dx, dy)
  const [ux, uy] = distance === 0 ? [0, 0] : [dx / distance, dy / distance]
  const x = props.from.x + ux * props.startInset
  const y = props.from.y + uy * props.startInset
  const length = Math.max(0, distance - props.startInset - props.endInset)

  return {
    width: `${length}px`,
    transform: `translate(${x}px, ${y}px) rotate(${Math.atan2(dy, dx)}rad)`,
    '--delay': `${props.delay}ms`,
  }
})
</script>

<template>
  <div class="arrow" :class="tone" :style="style">
    <span class="line" />
    <span class="head" />
  </div>
</template>

<style scoped>
.arrow {
  position: absolute;
  top: 0;
  left: 0;
  height: 0;
  transform-origin: 0 0;
  transition: color 400ms;
  pointer-events: none;
}

.neutral {
  color: #8c8c8c;
}

.remote {
  color: #d7263d;
}

.go {
  color: #1f9d55;
}

.line {
  position: absolute;
  top: -1.5px;
  left: 0;
  width: 100%;
  height: 3px;
  border-radius: 2px;
  background: currentColor;
  transform-origin: left;
}

.head {
  position: absolute;
  top: -7px;
  right: -4px;
  border-block: 7px solid transparent;
  border-left: 13px solid currentColor;
}

/* Drawing in: the line grows from its start, then the head appears. */
.arrow-enter-active {
  transition: opacity 0.9s linear var(--delay);
}

.arrow-enter-active .line {
  transition: transform 450ms ease-out var(--delay);
}

.arrow-enter-active .head {
  transition: opacity 150ms ease-out calc(var(--delay) + 400ms);
}

.arrow-enter-from .line {
  transform: scaleX(0);
}

.arrow-enter-from .head {
  opacity: 0;
}

/* Erasing: the line retracts towards its end. */
.arrow-leave-active {
  transition: opacity 350ms linear;
}

.arrow-leave-active .line {
  transition: transform 300ms ease-in;
  transform-origin: right;
}

.arrow-leave-active .head {
  transition: opacity 120ms ease-in;
}

.arrow-leave-to .line {
  transform: scaleX(0);
}

.arrow-leave-to .head {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .arrow,
  .arrow-enter-active,
  .arrow-enter-active .line,
  .arrow-enter-active .head,
  .arrow-leave-active,
  .arrow-leave-active .line,
  .arrow-leave-active .head {
    transition: none;
  }
}
</style>
