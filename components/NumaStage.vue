<script setup lang="ts">
import { PANEL_H, PANEL_W, PANEL_X, PANEL_Y, STAGE_H, STAGE_W, nodeHue } from './numaModel'

/**
 * Two NUMA node panels with the interconnect between them. Children are
 * positioned in stage pixels (see `numaModel.ts`).
 */
const nodes = [0, 1] as const
const INTERCONNECT_X = (PANEL_X[0] + PANEL_W + PANEL_X[1]) / 2
</script>

<template>
  <div class="stage" :style="{ width: `${STAGE_W}px`, height: `${STAGE_H}px` }">
    <section
      v-for="node in nodes"
      :key="node"
      class="panel"
      :style="{
        '--hue': nodeHue(node),
        left: `${PANEL_X[node]}px`,
        top: `${PANEL_Y}px`,
        width: `${PANEL_W}px`,
        height: `${PANEL_H}px`,
      }"
    >
      <h3 class="title">NUMA node {{ node }}</h3>
    </section>

    <div class="interconnect" :style="{ left: `${INTERCONNECT_X}px` }">
      <span class="label">interconnect</span>
    </div>

    <slot />
  </div>
</template>

<style scoped>
.stage {
  position: relative;
  flex: none;
  text-align: left;
}

.panel {
  position: absolute;
  box-sizing: border-box;
  border: 1.5px solid hsl(var(--hue) 60% 55% / 0.35);
  border-radius: 18px;
  background: hsl(var(--hue) 70% 55% / 0.06);
}

.title {
  position: absolute;
  top: 12px;
  left: 18px;
  margin: 0;
  color: hsl(var(--hue) 55% 45%);
  font: 600 0.8rem/1 ui-monospace, monospace;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.interconnect {
  position: absolute;
  top: 44px;
  bottom: 0;
  border-left: 2px dashed rgb(0 0 0 / 0.18);
}

.label {
  position: absolute;
  top: -22px;
  left: 0;
  translate: -50% 0;
  font: 500 0.75rem/1 ui-monospace, monospace;
  white-space: nowrap;
  opacity: 0.55;
}
</style>
