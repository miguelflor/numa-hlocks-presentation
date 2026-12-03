<script setup lang="ts">
import { computed } from 'vue'
import { useNav } from '@slidev/client'

/** Slide number in the bottom-right corner; the cover and full-bleed slides go without. */
const { currentLayout, currentSlideNo } = useNav()
const hidden = computed(() => currentLayout.value === 'cover' || currentLayout.value === 'none')
</script>

<template>
  <div v-if="!hidden" class="slide-number">{{ currentSlideNo }}</div>
</template>

<style scoped>
.slide-number {
  position: absolute;
  /* The slides come later in the DOM; a slide with its own background would cover the number. */
  z-index: 10;
  right: 28px;
  bottom: 16px;
  color: #64748b;
  font: 500 1.1rem/1 Inter, ui-sans-serif, system-ui, sans-serif;
  font-variant-numeric: tabular-nums;
}
</style>
