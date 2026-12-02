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

<div class="expectations">

<v-clicks>

- **No report of tuning**, so we expect a better difference between CLH and HCLH
- More threads we expect less percentage of remote handoffs
- Consequently a better throughput
- **CLH on NUMA** with a **worst** performance

</v-clicks>

</div>

<style>
.expectations {
  font-size: 1.9rem;
}

.expectations li {
  line-height: 1.3;
}

.expectations li + li {
  margin-top: 1.6rem;
}
</style>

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
---

# 

