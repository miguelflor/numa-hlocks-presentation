---
theme: default
title: CLH vs HCLH Queue Locks
colorSchema: light
fonts:
  sans: Inter
  serif: Inter
  mono: Fira Code
themeConfig:
  primary: '#2563eb'
---

# CLH vs HCLH

Queue locks from flat to NUMA-aware

<div class="pt-8 text-sm opacity-70">
Miguel Flor · 73864
<br/>
José Costa · 72899
</div>

<QrCode
  class="absolute bottom-10 right-10"
  url="https://miguelflor.github.io/numa-hlocks-presentation/"
/>

---
layout: default
clicks: 5
---

# The NUMA problem

<NumaDemo :step="$clicks" class="mt-4" />

---
layout: default
# Must equal the number of stages in components/ClhDemo.vue (4 processes x (3 lock + 2 unlock)).
clicks: 20
---

# CLH queue lock

<ClhDemo :step="$clicks" class="mt-2" />

---
layout: default
# Must equal the number of SCENES in components/numaModel.ts minus one.
clicks: 2
class: text-center
---

# CLH in NUMA

<NumaQueue :step="$clicks" />

---
layout: default
class: flex flex-col justify-center
---

# HCLH

<div class="key-points">

<v-clicks>

- One **local queue per NUMA node**, plus one **global queue**
- Threads line up in their **local queue** first
- A **combining delay** lets the local group grow
- The group joins the global queue **at once**
- Result: fewer **remote handoffs**

</v-clicks>

</div>

---
layout: default
# Must equal the number of captions in components/HclhDemo.vue minus one.
clicks: 9
class: text-center
---

# How HCLH works

<HclhDemo :step="$clicks" />


---
layout: default
# Must equal the number of scenes in components/SpliceDemo.vue minus one.
clicks: 6
class: text-center
---

# Splicing a slice: two swaps

<SpliceDemo :step="$clicks" />

---
layout: section
---

# Benchmarks

---
layout: default
# Must equal the number of captions in components/BenchRun.vue minus one.
clicks: 7
---

# How a benchmark run works

<BenchRun :step="$clicks" />

---
layout: default
# Must equal the number of captions in components/BenchLocks.vue minus one (overview, then one per lock).
clicks: 3
---

# Same benchmark, three locks

<BenchLocks :step="$clicks" />

---
layout: default
# Must equal the number of thread counts in data/clh_bench_times.csv minus one (components/BenchSweep.vue).
clicks: 6
---

# Thread counts and placement

<BenchSweep :step="$clicks" />

---
layout: default
# Must equal the number of thread counts in data/hclh_bench_wait_times.csv (one click per extra curve, plus the summary).
clicks: 6
---

# Fine tuning the combining delay

<DelayTuning :step="$clicks" />

---
layout: section
---

# Expectations

---
layout: none
# What do we expect.
# Per paper: the header, then one step per mark (components/PaperDesk.vue); minus one.
clicks: 3
---

<PaperDesk :step="$clicks" :names="['luchangco-2006', 'boyd-wickizer-2012']" />


---
layout: default
class: flex flex-col justify-center
---

# Expectations

<div class="key-points">

<v-clicks>

- **No report of tuning**, so we expect a better difference between CLH and HCLH
- More threads we expect less percentage of remote handoffs
- Consequently a better throughput
- **CLH on NUMA** with a **worst** performance

</v-clicks>

</div>

---
layout: section
---

# Results

---
layout: default
# One click per extra curve: UMA, then NUMA (components/PlacementComparison.vue).
clicks: 1
---

# UMA CLH vs NUMA CLH

<PlacementComparison :step="$clicks" />

---
layout: default
# Must equal the number of locks in components/LockComparison.vue (one click per extra lock, plus the log scale).
clicks: 3
---

# CLH vs HCLH vs pthread_mutex_t

<LockComparison :step="$clicks" />

---
layout: default
clicks: 1
---

# Problem 1: from 2 to 8 threads

<LockComparison focus-early-growth :step="$clicks" />

---
layout: default
clicks: 2
---

# Problem 2: from 16 threads on

<RemoteHandoffs :step="$clicks" />

---
layout: section
---

# Results Explanation

---
layout: default
# Must equal the number of steps in components/CcdDemo.vue minus one.
clicks: 4
---

# CCDs: a NUMA inside the socket

<CcdDemo :step="$clicks" />

---
layout: default
# One click per group: counts that fit in one CCD, then those that spill over several (components/CcdThroughput.vue).
clicks: 2
---

# CLH: throughput by CCDs used

<CcdThroughput lock="clh" :step="$clicks" />

---
layout: default
# One click: shade the thread counts where the throughput falls (components/CcdThroughput.vue).
clicks: 1
---

# pthread_mutex_t: throughput by CCDs used

<CcdThroughput lock="pthread" :step="$clicks" />

---
layout: default
class: flex flex-col justify-center
---

# Careful: these are hypotheses

<div class="key-points">

<v-clicks>

- The **CCD explanation** was **not measured**
- We need a profiler: **perf**
- **Cache misses** and cache activity per core

</v-clicks>

</div>

---
layout: section
---

# Conclusion

---
layout: default
class: flex flex-col justify-center
---

# HCLH doesn't pay off here

<div class="key-points">

<v-clicks>

- Remote handoffs **53.5% → 4.6%**, speedup **1.3×**
- **Combining delay** tuned for each thread count
- It knows **one** level of locality: the NUMA node

</v-clicks>

</div>

---
layout: statement
class: bg-black text-white
---

# “O HARDWARE IMPORTA”

<p class="author">João Lourenço</p>

<style>
h1 {
  font-size: 6rem;
  line-height: 1.15;
  font-weight: 800;
}

.author {
  margin-top: 2.5rem;
  font-size: 2.2rem;
  letter-spacing: 0.08em;
  color: #d4d4d4;
  /* The theme dims a paragraph right after a title. */
  opacity: 1;
}

.author::before {
  content: '— ';
}
</style>

---
layout: default
# One click per level of the tree, from the cores up (components/HmcsTree.vue).
clicks: 3
---

# HMCS: one lock per level

<HmcsTree :step="$clicks" />

---
layout: default
# One click per question: it appears highlighted while it is answered, the earlier ones dim.
clicks: 4
---

# Questions from the class

<div class="questions">
  <div class="question" :class="{ shown: $clicks >= 1, current: $clicks === 1 }">
    <span class="num">1</span>
    <p>The paper ends by mentioning <b>HMCS</b>. What advantages would it have over these implementations?</p>
  </div>
  <div class="question" :class="{ shown: $clicks >= 2, current: $clicks === 2 }">
    <span class="num">2</span>
    <p>With threads spread unevenly, <b>1 on one socket and 63 on the other</b>, how does your code keep that lone thread from <b>starving</b>?</p>
  </div>
  <div class="question" :class="{ shown: $clicks >= 3, current: $clicks === 3 }">
    <span class="num">3</span>
    <p>Would an <b>HHCLH</b> (Hierarchical Hierarchical CLH) that also respects the <b>CCD&nbsp;/&nbsp;L3</b> boundaries when choosing who enters the critical section be interesting, or even possible?</p>
  </div>
  <div class="question" :class="{ shown: $clicks >= 4, current: $clicks === 4 }">
    <span class="num">4</span>
    <p>Why no tests with different <b>critical-section sizes</b> and different <b>levels of contention</b>?</p>
  </div>
</div>

<style>
.questions {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  margin-top: 1.2rem;
}

.question {
  display: flex;
  align-items: center;
  gap: 1.1rem;
  padding: 0.7rem 1.1rem;
  border: 3px solid #d1d5db;
  border-radius: 0.8rem;
  background: #fff;
  /* Hidden questions keep their space, so the list doesn't jump as they appear. */
  opacity: 0;
  transform: translateY(0.8rem);
  transition: opacity 0.35s ease, transform 0.35s ease, background-color 0.35s ease, border-color 0.35s ease;
}

.question.shown {
  opacity: 0.35;
  transform: none;
}

.question p {
  margin: 0;
  font-size: 1.3rem;
  line-height: 1.35;
}

.question .num {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 50%;
  background: #374151;
  color: #fff;
  font-size: 1.4rem;
  font-weight: 700;
  transition: background-color 0.35s ease;
}

.question.current {
  opacity: 1;
  background: #fef3c7;
  border-color: #f59e0b;
}

.question.current .num {
  background: #f59e0b;
}

@media (prefers-reduced-motion: reduce) {
  .question,
  .question .num {
    transition: none;
  }
}
</style>

---
# Same as the cover (the first slide gets layout: cover by default), left up during Q&A.
layout: cover
---

# Q&A

Queue locks from flat to NUMA-aware

<div class="pt-8 text-sm opacity-70">
Miguel Flor · 73864
<br/>
José Costa · 72899
</div>

<QrCode
  class="absolute bottom-10 right-10"
  url="https://miguelflor.github.io/numa-hlocks-presentation/"
/>
