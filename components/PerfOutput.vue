<script setup lang="ts">
import { computed } from 'vue'
import twoThreads from '../data/perf/clh-2-threads.txt?raw'
import sixThreads from '../data/perf/clh-6-threads.txt?raw'

/**
 * An example of `perf stat`: the same CLH run with 2 and with 6 threads, as
 * text in a terminal. Only there so the audience sees what perf prints; it was
 * run on a laptop, not on the EPYC (see scripts/perf-demo.c). `clicks: 1`:
 *   0  2 threads.
 *   1  6 threads; the instructions line is highlighted.
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

const EVENTS = 'task-clock,cycles,instructions,L1-dcache-load-misses,cache-misses'
const HIGHLIGHT = 'instructions'

const RUNS = [
  { threads: 2, output: twoThreads },
  { threads: 6, output: sixThreads },
] as const

const step = computed(() => Math.max(0, Math.min(Math.trunc(props.step), RUNS.length - 1)))
const run = computed(() => RUNS[step.value])

/** One entry per output line, so the instructions line can be highlighted. */
const lines = computed(() =>
  run.value.output
    .trimEnd()
    .split('\n')
    .map((text) => ({ text, highlighted: step.value > 0 && text.trimEnd().endsWith(HIGHLIGHT) })),
)
</script>

<template>
  <div class="perf-output">
    <div class="header">
      <span class="threads">{{ run.threads }} threads</span>
      <span class="note">CLH · 10M acquisitions · a laptop, not the EPYC</span>
    </div>

    <Transition name="swap" mode="out-in">
      <div :key="run.threads" class="terminal">
        <p class="command">
          <span class="prompt">$</span> perf stat -e {{ EVENTS }} ./demo {{ run.threads }}
        </p>
        <pre class="output"><span
          v-for="(line, i) in lines"
          :key="i"
          class="line"
          :class="{ highlighted: line.highlighted }"
        >{{ line.text }}</span></pre>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.perf-output {
  --ink: #1e293b;
  --amber: #f59e0b;

  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  margin-top: 0.4rem;
}

.header {
  display: flex;
  align-items: baseline;
  gap: 1.2rem;
}

.threads {
  color: var(--ink);
  font-size: 2.2rem;
  font-weight: 800;
}

.note {
  color: #64748b;
  font-size: 1.1rem;
}

.terminal {
  padding: 1.1rem 1.4rem;
  border-radius: 0.9rem;
  background: var(--ink);
  color: #e2e8f0;
  font-family: 'Fira Code', ui-monospace, monospace;
  box-shadow: 0 6px 20px rgb(0 0 0 / 0.18);
}

.command {
  margin: 0 0 0.9rem;
  font-size: 1.05rem;
  line-height: 1.4;
  color: #94a3b8;
  overflow-wrap: anywhere;
}

.prompt {
  color: #34d399;
  font-weight: 700;
}

.output {
  margin: 0;
  padding: 0;
  background: none;
  font-size: 1.3rem;
  line-height: 1.55;
}

.line {
  display: block;
  margin: 0 -0.6rem;
  padding: 0 0.6rem;
  border-radius: 0.3rem;
  white-space: pre;
}

.line.highlighted {
  background: rgb(245 158 11 / 0.22);
  box-shadow: inset 4px 0 0 var(--amber);
  color: #fef3c7;
  font-weight: 700;
}

.swap-enter-active,
.swap-leave-active {
  transition: opacity 250ms ease;
}

.swap-enter-from,
.swap-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .swap-enter-active,
  .swap-leave-active {
    transition: none;
  }
}
</style>
