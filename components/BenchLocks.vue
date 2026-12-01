<script setup lang="ts">
import { computed } from 'vue'
import { compactCount } from './chart'
import { CLH, HCLH, HCLH_DELAYS, PTHREAD, TOTAL_ACQS } from './lockResults'

/**
 * The three lock benchmarks run the same code; only the lock main creates
 * changes (bench/clh_bench_times.c, hclh_bench_times.c, pthread_bench.c).
 *
 *   0  the shared code; what stays the same for every lock
 *   1  CLH: the lock counts its own handoffs from its queue nodes
 *   2  HCLH: the same count, plus the combining delay for each thread count
 *   3  pthread_mutex_t: no queue nodes, so a wrapper counts the handoffs
 *
 * The slide must declare `clicks: 3` (one less than the number of captions).
 */
const props = withDefaults(defineProps<{ step?: number }>(), { step: 0 })

type LockId = 'clh' | 'hclh' | 'pthread'

interface LockTab {
  id: LockId
  name: string
  color: string
  /** What main calls to create the lock. */
  create: string
}

const LOCKS: readonly LockTab[] = [
  { id: 'clh', name: CLH.name, color: CLH.color, create: 'clh_lock_new()' },
  { id: 'hclh', name: HCLH.name, color: HCLH.color, create: 'hclh_lock_new(delay)' },
  { id: 'pthread', name: PTHREAD.name, color: PTHREAD.color, create: 'mutex_new()' },
]

const TOTAL = compactCount(TOTAL_ACQS)

const CAPTIONS = [
  'Every lock is benchmarked with the same code. Only the lock that main creates changes.',
  'CLH counts its own handoffs: on every acquire, a thread compares its node with its predecessor’s.',
  'HCLH counts them the same way, and gets the combining delay that was best for each thread count.',
  'pthread_mutex_t has no queue nodes, so a small wrapper counts the handoffs inside the critical section.',
] as const

/** Held fixed across the three locks. */
const SAME_FOR_ALL = [
  'threads pinned the same way',
  `${TOTAL} acquisitions per run`,
  'same barrier, loop and clock',
  'same counter check',
] as const

const step = computed(() => Math.max(0, Math.min(Math.trunc(props.step), CAPTIONS.length - 1)))
const caption = computed(() => CAPTIONS[step.value])
/** The lock under test, or null on the overview step. */
const active = computed<LockTab | null>(() => (step.value >= 1 ? LOCKS[step.value - 1] : null))
const lockColor = computed(() => active.value?.color ?? '#f59e0b')
</script>

<template>
  <div class="bench-locks" :style="{ '--lock': lockColor }">
    <p :key="step" class="caption">{{ caption }}</p>

    <div class="stage">
      <!-- The benchmark, trimmed to what runs ------------------------------->
      <section class="card code-card">
        <div class="card-title">the benchmark</div>
        <pre class="code"><code><span class="comment">// main</span>
lock = <span class="slot" :class="{ 'is-empty': !active }"><Transition name="swap" mode="out-in"><span :key="active?.id ?? 'none'">{{ active?.create ?? 'which lock?' }}</span></Transition></span>;
<span class="comment">// every thread</span>
pin(cpu);
barrier_wait(&amp;start);
<span class="kw">for</span> (i = 0; i &lt; iters; i++) {
    <span class="uses-lock">acquire(lock);</span>
    counter++;
    <span class="uses-lock">release(lock);</span>
}</code></pre>
      </section>

      <!-- The lock under test ---------------------------------------------->
      <section class="card lock-card">
        <div class="tabs">
          <span
            v-for="lock in LOCKS"
            :key="lock.id"
            class="tab"
            :class="{ 'is-active': active?.id === lock.id, 'is-idle': !active }"
            :style="{ '--tab': lock.color }"
          >
            {{ lock.name }}
          </span>
        </div>

        <Transition name="swap" mode="out-in">
          <ul v-if="!active" key="same" class="same-list">
            <li v-for="(item, i) in SAME_FOR_ALL" :key="item" :style="{ animationDelay: `${i * 120}ms` }">
              <span class="check">✓</span>{{ item }}
            </li>
          </ul>

          <div v-else-if="active.id === 'clh'" key="clh" class="detail">
            <div class="detail-title">local or remote? (in the lock)</div>
            <pre class="code small"><code><span class="kw">if</span> (pred-&gt;numa_node == me-&gt;numa_node)
    local++;
<span class="kw">else</span>
    remote++;</code></pre>
          </div>

          <div v-else-if="active.id === 'hclh'" key="hclh" class="detail">
            <div class="detail-title">combining delay, per thread count</div>
            <div class="delays" :style="{ gridTemplateColumns: `repeat(${HCLH_DELAYS.length}, 1fr)` }">
              <div
                v-for="(d, i) in HCLH_DELAYS"
                :key="d.threads"
                class="delay"
                :style="{ animationDelay: `${150 + i * 90}ms` }"
              >
                <span class="delay-threads">{{ d.threads }}</span>
                <span class="delay-us">{{ d.us }} µs</span>
              </div>
            </div>
            <div class="detail-title">local or remote? (in the lock)</div>
            <p class="same-as">same check as CLH</p>
          </div>

          <div v-else key="pthread" class="detail">
            <div class="detail-title">local or remote? (wrapper)</div>
            <pre class="code small"><code>pthread_mutex_lock(&amp;m-&gt;mutex);
<span class="kw">if</span> (m-&gt;last_node == my_node)
    local++;
<span class="kw">else</span>
    remote++;
m-&gt;last_node = my_node;</code></pre>
          </div>
        </Transition>
      </section>
    </div>
  </div>
</template>

<style scoped>
.bench-locks {
  --ink: #1e293b;
  --slate: #475569;
  --amber: #f59e0b;
  --amber-fill: #fef3c7;

  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
}

.caption {
  min-height: 2.9em;
  max-width: 900px;
  margin: 0;
  font-size: 1.1rem;
  line-height: 1.45;
  text-align: center;
  animation: fade-in 350ms ease-out both;
}

.stage {
  display: grid;
  /* The code needs less width than the lock card's delay chips. */
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: 1.2rem;
  width: 100%;
  max-width: 900px;
}

.card {
  border: 1.5px solid #cbd5e1;
  border-radius: 14px;
  background: #f8fafc;
  padding: 0.9rem 1.2rem 1rem;
}

.card-title,
.detail-title {
  color: var(--slate);
  font: 600 0.8rem/1 'Fira Code', ui-monospace, monospace;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

/* Code ---------------------------------------------------------------------- */
.code {
  margin: 0.7rem 0 0;
  padding: 0;
  background: none;
  color: var(--ink);
  font: 500 1.05rem/1.6 'Fira Code', ui-monospace, monospace;
  /* `->` and `==` must read as C, not as arrows. */
  font-variant-ligatures: none;
  white-space: pre;
}

.code.small {
  margin-top: 0.5rem;
}

.comment {
  color: #64748b;
}

.kw {
  color: #7c3aed;
  font-weight: 600;
}

.slot {
  display: inline-block;
  padding: 0 0.4rem;
  border: 2.5px solid var(--lock);
  border-radius: 6px;
  background: color-mix(in srgb, var(--lock) 14%, white);
  font-weight: 700;
  transition:
    border-color 400ms,
    background-color 400ms;
}

.slot.is-empty {
  border-style: dashed;
  color: #92400e;
  font-style: italic;
  font-weight: 500;
}

/* acquire/release go through whichever lock is in the slot. */
.uses-lock {
  border-radius: 4px;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--lock) 16%, white);
  background: color-mix(in srgb, var(--lock) 16%, white);
  transition:
    box-shadow 400ms,
    background-color 400ms;
}

/* Lock card ----------------------------------------------------------------- */
.tabs {
  display: flex;
  gap: 0.5rem;
}

.tab {
  padding: 0.35rem 0.8rem;
  border: 2px solid #cbd5e1;
  border-radius: 999px;
  background: white;
  color: #94a3b8;
  font: 700 0.95rem/1.2 'Fira Code', ui-monospace, monospace;
  transition:
    background-color 400ms,
    border-color 400ms,
    color 400ms,
    transform 400ms;
}

/* On the overview step every lock is a candidate. */
.tab.is-idle {
  border-color: var(--tab);
  color: var(--tab);
}

.tab.is-active {
  border-color: var(--tab);
  background: var(--tab);
  color: white;
  transform: scale(1.06);
}

.same-list {
  margin: 1.1rem 0 0;
  padding: 0;
  list-style: none;
}

.same-list li {
  margin: 0 0 0.6rem;
  padding: 0;
  font-size: 1.15rem;
  line-height: 1.3;
  animation: rise 400ms ease-out both;
}

.check {
  margin-right: 0.6rem;
  color: #1f9d55;
  font-weight: 800;
}

.detail {
  margin-top: 1.1rem;
}

/* One chip per thread count (the count comes from the CSV). */
.delays {
  display: grid;
  gap: 0.3rem;
  margin: 0.55rem 0 1.1rem;
}

.delay {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0.35rem 0;
  border: 2px solid var(--lock);
  border-radius: 10px;
  background: white;
  animation: rise 400ms ease-out both;
}

.delay-threads {
  color: var(--slate);
  font: 600 0.8rem/1.2 'Fira Code', ui-monospace, monospace;
  white-space: nowrap;
}

.delay-threads::after {
  content: ' thr';
}

.delay-us {
  color: var(--lock);
  font-size: 1.1rem;
  font-weight: 800;
  white-space: nowrap;
}

.same-as {
  margin: 0.4rem 0 0;
  font-size: 1.15rem;
}

/* Transitions --------------------------------------------------------------- */
.swap-enter-active,
.swap-leave-active {
  transition:
    opacity 250ms,
    transform 250ms;
}

.swap-enter-from {
  opacity: 0;
  transform: translateY(8px);
}

.swap-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .caption,
  .same-list li,
  .delay {
    animation: none;
  }

  .slot,
  .uses-lock,
  .tab,
  .swap-enter-active,
  .swap-leave-active {
    transition: none;
  }
}
</style>
