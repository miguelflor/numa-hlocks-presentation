# AGENTS.md

Guide for AI agents (and people) working on this repository.

## What this is

A [Slidev](https://sli.dev/) presentation, **"CLH vs HCLH: queue locks from flat to NUMA-aware"**, by
Miguel Flor and José Costa. It presents a university project (concurrency course) that implements the CLH and
HCLH (hierarchical CLH) queue locks in C and benchmarks them against `pthread_mutex_t` on a two-socket AMD EPYC
machine.

- Project code, benchmarks and report: `~/uni/conc/numa-hlocks` (`bench_results/*.csv`, `report/ieeeconf.tex`).
- The HCLH paper (Luchangco et al.): `paper/`.
- Deployed to GitHub Pages on every push to `main` (`.github/workflows/deploy.yml`, built with `--router-mode hash`
  and a repo base path). The cover slide's QR code points to that site.

The slides are presented live in a classroom (and may be exported to PowerPoint), so **everything must be readable
from the back of the room**: big text, thick lines, high contrast. The presenter narrates; slides show the picture,
not paragraphs of explanation.

## Commands

```sh
npm install
npm run dev      # slidev --open, http://localhost:3030
npm run build    # static site into dist/ (git-ignored)
npm run export   # PDF/PNG/PPTX, needs playwright-chromium
```

There is no test suite: run `npm run build` to check that everything compiles, then look at the slides in the
browser, clicking through every step **forwards and backwards**.

## Layout

```
slides.md              all slides (frontmatter per slide, `---` separated)
style.css              global CSS: `.key-points` for bullet slides, left-aligned titles
global-bottom.vue      slide number in the bottom-right corner (not on the cover or `layout: none`)
components/            Vue components, auto-registered by Slidev (use them as <Name /> in slides.md)
  *Demo.vue, NumaQueue, SpliceDemo   lock algorithm animations (NUMA, CLH, HCLH, splicing)
  CcdDemo.vue          one EPYC 7343: assumed shared L3 vs 4 CCDs with their own slice ("Results Explanation")
  DelayTuning.vue      HCLH throughput vs combining delay, one curve per thread count
  LockComparison.vue   CLH vs HCLH vs pthread_mutex_t throughput (also the "Problem 1" slide, focus-early-growth)
  PlacementComparison.vue  CLH on one socket (UMA) vs split across both (NUMA) throughput
  RemoteHandoffs.vue   share of cross-socket handoffs + HCLH speedup ("Problem 2" slide)
  CcdThroughput.vue    one lock's throughput with the CCDs used under each thread count (`lock="clh"` / `"pthread"`)
  HmcsTree.vue         HMCS lock tree (machine, sockets, CCDs, cores), built bottom-up by clicks
  PerfOutput.vue       example `perf stat` output as a terminal (data/perf/*.txt, made with scripts/perf-demo.c)
  PaperDesk.vue        papers side by side: scrolls to a page, zooms in, amber pen underlines phrases
  paperTypes.ts        types for PaperDesk.vue and papers/*.ts
  chart.ts             shared chart helpers: CSV parsing, useSlideShown, useTweened, niceStep, linePath
  lockResults.ts       loads the lock comparison CSVs (split placement) once, for every chart
  numaModel.ts, geometry.ts          shared geometry/scene data for the NUMA animations
papers/                one data file per paper for <PaperDesk :names="[...]" /> (pages, underline rectangles)
public/papers/<name>/  page images rendered with pdftoppm (commands in the paper's data file)
scripts/pdf-highlights.py          finds a phrase in a PDF page and prints its rectangles for papers/*.ts
data/                  benchmark CSVs copied from ~/uni/conc/numa-hlocks/bench_results
images/, snippets/, pages/          static assets and Slidev examples
```

## How animated slides work

Every animated component follows the same pattern; keep new ones consistent:

- **Driven by clicks.** The component takes a `step` prop and is used as `<Comp :step="$clicks" />`. The slide's
  frontmatter declares `clicks: N`, with a YAML comment saying where `N` comes from. When you add or remove steps,
  update both `clicks:` and the component's doc comment.
- **Pure function of `step`.** What is drawn depends only on `step` (and whether the slide is shown), never on
  click history, so going back or jumping to any click renders the right picture. Motion comes from CSS
  transitions between states.
- **Doc comment at the top** of `<script setup>` listing what each step shows.
- **SVG with a fixed `viewBox`** (about 920 wide) and named geometry constants, no magic numbers in the template.
- **Charts** (`DelayTuning`, `LockComparison`, `RemoteHandoffs`):
  - read data from `data/*.csv` through `?raw` imports and `okRows()`; never hard-code benchmark numbers;
  - use `useSlideShown()` so entry animations play when the slide appears, not while Slidev preloads it;
  - animate axis changes with `useTweened()` and recompute paths each frame (CSS cannot transition path `d` in
    every browser); lines draw in with `pathLength="1"` + `stroke-dashoffset`;
  - colours: CLH `#eb6834`, HCLH `#2a78d6`, pthread `#1baf7a` (from `lockResults.ts`, matching the report);
    highlights use amber (`#fef3c7` fill, `#f59e0b` stroke).
- Respect `prefers-reduced-motion` (disable transitions in a media query).
- Styles are `scoped`; Inter for text, Fira Code for code.

## Data

`data/` holds copies of the project's benchmark results. If the benchmarks are re-run, copy the new CSVs from
`~/uni/conc/numa-hlocks/bench_results/` and the charts update by themselves (check that `clicks:` still match the
number of thread counts / locks). Columns: `lock, placement, [wait_ns,] threads, iters_per_thread, avg_s,
mops_per_s, avg_local, avg_remote, status`; rows with `status != ok` are skipped. Charts use the `split` placement
(threads spread over both sockets).

## Conventions

- TypeScript in `<script setup lang="ts">`, idiomatic Vue 3 (Composition API, `computed`, typed props with
  `withDefaults(defineProps<...>())`).
- Shared logic goes into `chart.ts` / `lockResults.ts` instead of being copied between components.
- Comments explain *why*, not what. Keep them short.
- Commit messages: `feat: ...` style, short.
- Content decisions belong to the authors: the slides **show** results; the explanations (e.g. the CCD topology
  hypothesis for the strange results) are kept for a separate "explanation" part. Don't add explanatory text to
  slides unless asked.
