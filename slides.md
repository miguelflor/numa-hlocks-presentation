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
Miguel Flor · 73864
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
clicks: 20
---

# CLH queue lock

<ClhDemo :step="$clicks" class="mt-2" />

---
layout: default
# Must equal the number of actions in components/numaModel.ts (PROBLEM).
clicks: 4
class: text-center
---

# CLH in NUMA

<NumaQueue variant="problem" :step="$clicks" />

---
layout: default
# Must equal the number of actions in components/numaModel.ts (GROUPED).
clicks: 4
class: text-center
---

# Keep the line on the same node

<NumaQueue variant="grouped" :step="$clicks" />
