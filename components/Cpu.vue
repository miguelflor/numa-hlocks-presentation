<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string
    hue: number
    /** Centre of the CPU in its stage, in px. */
    x: number
    y: number
    /** Filled in: this CPU is the one doing the work right now. */
    active?: boolean
    size?: number
  }>(),
  { active: false, size: 64 },
)
</script>

<template>
  <div
    class="cpu"
    :class="{ active }"
    :style="{
      '--hue': hue,
      left: `${x - size / 2}px`,
      top: `${y - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
    }"
  >
    {{ label }}
  </div>
</template>

<style scoped>
.cpu {
  position: absolute;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  border: 2px solid hsl(var(--hue) 60% 55%);
  border-radius: 50%;
  background: white;
  color: hsl(var(--hue) 55% 40%);
  font: 600 0.95rem/1 ui-monospace, monospace;
  transition:
    background-color 300ms,
    color 300ms;
}

.cpu.active {
  background: hsl(var(--hue) 70% 55%);
  color: white;
}
</style>
