<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { PaperData, PaperRect } from './paperTypes'

/**
 * Papers laid side by side on a desk. For each paper in turn the camera shows
 * its first page, scrolls down to page `scrollTo`, then zooms to each mark
 * while an amber pen underlines it. Moving on to the next paper is a sideways
 * pan: each paper's first page lies level with the last page shown of the
 * previous one.
 *
 *   per paper:  first page, scrolled to `scrollTo` (skipped if it is page 1),
 *               one step per mark
 *
 * A slide using this needs `clicks: <number of steps over all papers> - 1`.
 *
 * The desk fills its nearest positioned ancestor; pass `aspect` when that box
 * is not the 16:9 slide.
 */
const props = withDefaults(
  defineProps<{ names: readonly string[]; step?: number; aspect?: number }>(),
  { step: 0, aspect: 16 / 9 },
)

const modules = import.meta.glob<{ default: PaperData }>('../papers/*.ts', { eager: true })

const papers = computed<PaperData[]>(() =>
  props.names.map((name) => {
    const module = modules[`../papers/${name}.ts`]
    if (module === undefined) {
      const known = Object.keys(modules).map((path) => path.replace(/^.*\/|\.ts$/g, ''))
      throw new Error(`Unknown paper "${name}". Available: ${known.join(', ')}`)
    }
    return module.default
  }),
)

/** Page height and the gap between pages, as fractions of the desk height. */
const PAGE_HEIGHT = 0.9
const PAGE_GAP = 0.05
const PAGE_PITCH = PAGE_HEIGHT + PAGE_GAP
const PAGE_MARGIN = (1 - PAGE_HEIGHT) / 2
/** Distance between the centres of neighbouring papers, as a fraction of the desk width. */
const PAPER_SPACING = 0.75
/** Where the focused mark is centred, as fractions of the desk. */
const FOCUS_X = 0.5
const FOCUS_Y = 0.45
/** Largest share of the desk a focused mark may cover, and the zoom limit. */
const FOCUS_MAX_W = 0.8
const FOCUS_MAX_H = 0.3
const MAX_ZOOM = 3.4

const CAMERA_MS = 650
/** Extra camera time per desk height travelled, so long moves stay readable. */
const TRAVEL_MS_PER_HEIGHT = 85
/** The pen starts once the camera is almost in place. */
const PEN_START = 0.85
const PEN_MS_PER_PERCENT = 10
const PEN_MIN_MS = 150
const PEN_MAX_MS = 450

interface Shot {
  paper: number
  page: number
  /** Mark index within the paper, or null for a whole page. */
  mark: number | null
}

const shots = computed<Shot[]>(() =>
  papers.value.flatMap((paper, index) => {
    const pages: Shot[] = [{ paper: index, page: 1, mark: null }]
    if (paper.scrollTo !== 1) pages.push({ paper: index, page: paper.scrollTo, mark: null })
    const marks = paper.marks.map((mark, i) => ({ paper: index, page: mark.page, mark: i }))
    return [...pages, ...marks]
  }),
)

const step = computed(() =>
  Math.max(0, Math.min(Math.trunc(props.step), shots.value.length - 1)),
)
const shot = computed(() => shots.value[step.value])

/** Page geometry of every paper, in fractions of the desk. */
const layout = computed(() => {
  let top = 0
  return papers.value.map((paper, index) => {
    const width = (PAGE_HEIGHT * paper.aspect) / props.aspect
    const centreX = 0.5 + index * PAPER_SPACING
    const column = { top, left: centreX - width / 2, width, centreX }
    const lastPage = shots.value.filter((s) => s.paper === index).at(-1)?.page ?? 1
    top += (lastPage - 1) * PAGE_PITCH
    return column
  })
})

const pageTop = (paper: number, page: number): number =>
  layout.value[paper].top + PAGE_MARGIN + (page - 1) * PAGE_PITCH

function boundsOf(rects: readonly PaperRect[]): PaperRect {
  const x0 = Math.min(...rects.map((r) => r.x))
  const y0 = Math.min(...rects.map((r) => r.y))
  const x1 = Math.max(...rects.map((r) => r.x + r.w))
  const y1 = Math.max(...rects.map((r) => r.y + r.h))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** What the camera looks at: a point on the desk and a zoom. */
const camera = computed(() => {
  const { paper, page, mark } = shot.value
  const column = layout.value[paper]
  if (mark === null) {
    return { x: column.centreX, y: pageTop(paper, page) + PAGE_HEIGHT / 2, scale: 1, focusY: 0.5 }
  }

  const box = boundsOf(papers.value[paper].marks[mark].rects)
  const width = (column.width * box.w) / 100
  const height = (PAGE_HEIGHT * box.h) / 100
  return {
    x: column.left + (column.width * (box.x + box.w / 2)) / 100,
    y: pageTop(paper, page) + (PAGE_HEIGHT * (box.y + box.h / 2)) / 100,
    scale: Math.min(FOCUS_MAX_W / width, FOCUS_MAX_H / height, MAX_ZOOM),
    focusY: FOCUS_Y,
  }
})

const cameraTransform = computed(() => {
  const { x, y, scale, focusY } = camera.value
  const focusX = shot.value.mark === null ? 0.5 : FOCUS_X
  const tx = (focusX - scale * x) * 100
  const ty = (focusY - scale * y) * 100
  return `translate(${tx}%, ${ty}%) scale(${scale})`
})

// Only the timing depends on where the camera came from; the picture never does.
const travelled = ref(0)
watch(
  camera,
  (now, before) => {
    travelled.value = Math.hypot((now.x - before.x) * props.aspect, now.y - before.y)
  },
  { flush: 'sync' },
)
const cameraMs = computed(() => CAMERA_MS + travelled.value * TRAVEL_MS_PER_HEIGHT)

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

/** Index into `shots` of each mark, so a mark stays underlined once reached. */
function shotOfMark(paper: number, mark: number): number {
  return shots.value.findIndex((s) => s.paper === paper && s.mark === mark)
}

interface MarkView {
  on: boolean
  lines: Record<string, string>[]
}

const pageViews = computed(() =>
  papers.value.flatMap((paper, index) => {
    const column = layout.value[index]
    const marks = paper.marks.map((mark, i) => {
      // Draw the lines one after another, like a hand moving down the text.
      let delay = cameraMs.value * PEN_START
      const lines = mark.rects.map((rect) => {
        const duration = clamp(rect.w * PEN_MS_PER_PERCENT, PEN_MIN_MS, PEN_MAX_MS)
        const style = {
          left: `${rect.x}%`,
          top: `${rect.y}%`,
          width: `${rect.w}%`,
          height: `${rect.h}%`,
          '--duration': `${duration}ms`,
          '--delay': `${delay}ms`,
        }
        delay += duration
        return style
      })
      return { page: mark.page, view: { on: step.value >= shotOfMark(index, i), lines } }
    })

    return paper.pages.map((src, p) => ({
      key: src,
      url: `${import.meta.env.BASE_URL}${src}`,
      alt: `${paper.citation}, page ${p + 1}`,
      marks: marks.filter((m) => m.page === p + 1).map((m): MarkView => m.view),
      style: {
        left: `${column.left * 100}%`,
        top: `${pageTop(index, p + 1) * 100}%`,
        width: `${column.width * 100}%`,
        height: `${PAGE_HEIGHT * 100}%`,
      },
    }))
  }),
)

/** The citation of the paper in view, hidden while zoomed into its text. */
const citation = computed(() =>
  shot.value.mark === null ? papers.value[shot.value.paper].citation : null,
)
</script>

<template>
  <div class="desk" :style="{ '--camera': `${cameraMs}ms` }">
    <div class="camera" :style="{ transform: cameraTransform }">
      <div v-for="page in pageViews" :key="page.key" class="page" :style="page.style">
        <img class="scan" :src="page.url" :alt="page.alt" draggable="false" />

        <template v-for="(mark, index) in page.marks" :key="index">
          <span
            v-for="(style, line) in mark.lines"
            :key="line"
            class="underline"
            :class="{ on: mark.on }"
            :style="style"
          />
        </template>
      </div>
    </div>

    <Transition name="citation" mode="out-in">
      <p v-if="citation" :key="citation" class="citation">{{ citation }}</p>
    </Transition>
  </div>
</template>

<style scoped>
.desk {
  --pen: #f59e0b;
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: #f1f1ef;
}

.camera {
  position: absolute;
  inset: 0;
  transform-origin: 0 0;
  transition: transform var(--camera) cubic-bezier(0.65, 0, 0.35, 1);
}

.page {
  position: absolute;
  background: white;
  box-shadow: 0 2px 4px rgb(0 0 0 / 0.12), 0 12px 32px rgb(0 0 0 / 0.14);
}

.scan {
  display: block;
  width: 100%;
  height: 100%;
  user-select: none;
}

/* A pen line along the bottom of each text line, drawn left to right. */
.underline {
  position: absolute;
  pointer-events: none;
  background: linear-gradient(var(--pen), var(--pen)) left bottom / 100% 1.6px no-repeat;
  clip-path: inset(0 100% 0 0);
  transition: clip-path var(--duration) linear 0ms;
}

.underline.on {
  clip-path: inset(0 0 0 0);
  transition-delay: var(--delay);
}

.citation {
  position: absolute;
  left: 24px;
  bottom: 14px;
  margin: 0;
  color: rgb(0 0 0 / 0.55);
  font: 500 0.75rem/1 'Fira Code', ui-monospace, monospace;
}

.citation-enter-active,
.citation-leave-active {
  transition: opacity 250ms ease-out;
}

.citation-enter-from,
.citation-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .camera,
  .underline,
  .citation-enter-active,
  .citation-leave-active {
    transition: none;
  }
}
</style>
