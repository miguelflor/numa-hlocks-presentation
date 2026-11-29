<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { PaperData, PaperRect } from './paperTypes'

/**
 * The pages of a paper stacked on a desk. The camera scrolls down to a page
 * and then zooms to each mark in turn while an amber pen underlines it.
 *
 *   step 0      the first page
 *   step 1      scrolled to page `scrollTo`
 *   step 1 + i  zoomed into mark i, underlined
 *
 * A slide using this needs `clicks: <number of marks> + 1`.
 *
 * The desk fills its nearest positioned ancestor; pass `aspect` when that box
 * is not the 16:9 slide, so two papers can sit side by side.
 */
const props = withDefaults(defineProps<{ name: string; step?: number; aspect?: number }>(), {
  step: 0,
  aspect: 16 / 9,
})

const papers = import.meta.glob<{ default: PaperData }>('../papers/*.ts', { eager: true })

const paper = computed<PaperData>(() => {
  const module = papers[`../papers/${props.name}.ts`]
  if (module === undefined) {
    const known = Object.keys(papers).map((path) => path.replace(/^.*\/|\.ts$/g, ''))
    throw new Error(`Unknown paper "${props.name}". Available: ${known.join(', ')}`)
  }
  return module.default
})

/** Page height and the gap between pages, as fractions of the desk height. */
const PAGE_HEIGHT = 0.9
const PAGE_GAP = 0.05
/** Where the focused mark is centred, as fractions of the desk. */
const FOCUS_X = 0.5
const FOCUS_Y = 0.45
/** Largest share of the desk a focused mark may cover, and the zoom limit. */
const FOCUS_MAX_W = 0.8
const FOCUS_MAX_H = 0.3
const MAX_ZOOM = 3.4

const CAMERA_MS = 650
/** Extra camera time per page travelled, so a long scroll stays readable. */
const SCROLL_MS_PER_PAGE = 80
/** The pen starts once the camera is almost in place. */
const PEN_START = 0.85
const PEN_MS_PER_PERCENT = 10
const PEN_MIN_MS = 150
const PEN_MAX_MS = 450

const pageWidth = computed(() => (PAGE_HEIGHT * paper.value.aspect) / props.aspect)
const pageLeft = computed(() => (1 - pageWidth.value) / 2)
const pageTop = (page: number): number => (1 - PAGE_HEIGHT) / 2 + (page - 1) * (PAGE_HEIGHT + PAGE_GAP)

const markCount = computed(() => paper.value.marks.length)
const step = computed(() => Math.max(0, Math.min(Math.trunc(props.step), markCount.value + 1)))

/** Index of the mark the camera is on, or null while looking at a whole page. */
const focusIndex = computed(() => (step.value >= 2 ? step.value - 2 : null))

const cameraPage = computed(() => {
  if (focusIndex.value !== null) return paper.value.marks[focusIndex.value].page
  return step.value === 0 ? 1 : paper.value.scrollTo
})

// Only the timing depends on where the camera came from; the picture never does.
const pagesTravelled = ref(0)
watch(cameraPage, (now, before) => (pagesTravelled.value = Math.abs(now - before)), {
  flush: 'sync',
})
const cameraMs = computed(() => CAMERA_MS + pagesTravelled.value * SCROLL_MS_PER_PAGE)

function boundsOf(rects: readonly PaperRect[]): PaperRect {
  const x0 = Math.min(...rects.map((r) => r.x))
  const y0 = Math.min(...rects.map((r) => r.y))
  const x1 = Math.max(...rects.map((r) => r.x + r.w))
  const y1 = Math.max(...rects.map((r) => r.y + r.h))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** Camera as a CSS transform, in percent of the desk. */
const cameraTransform = computed(() => {
  if (focusIndex.value === null) {
    const ty = (pageTop(1) - pageTop(cameraPage.value)) * 100
    return `translate(0%, ${ty}%) scale(1)`
  }

  const mark = paper.value.marks[focusIndex.value]
  const box = boundsOf(mark.rects)
  const width = (pageWidth.value * box.w) / 100
  const height = (PAGE_HEIGHT * box.h) / 100
  const scale = Math.min(FOCUS_MAX_W / width, FOCUS_MAX_H / height, MAX_ZOOM)

  const centreX = pageLeft.value + (pageWidth.value * (box.x + box.w / 2)) / 100
  const centreY = pageTop(mark.page) + (PAGE_HEIGHT * (box.y + box.h / 2)) / 100
  const tx = (FOCUS_X - scale * centreX) * 100
  const ty = (FOCUS_Y - scale * centreY) * 100
  return `translate(${tx}%, ${ty}%) scale(${scale})`
})

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

interface MarkView {
  on: boolean
  lines: Record<string, string>[]
}

/** Marks grouped by page, so each one is drawn on top of its page image. */
const marksByPage = computed<Map<number, MarkView[]>>(() => {
  const byPage = new Map<number, MarkView[]>()
  paper.value.marks.forEach((mark, index) => {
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
    byPage.set(mark.page, [...(byPage.get(mark.page) ?? []), { on: step.value >= index + 2, lines }])
  })
  return byPage
})

const pageViews = computed(() =>
  paper.value.pages.map((src, index) => ({
    url: `${import.meta.env.BASE_URL}${src}`,
    marks: marksByPage.value.get(index + 1) ?? [],
    style: {
      left: `${pageLeft.value * 100}%`,
      top: `${pageTop(index + 1) * 100}%`,
      width: `${pageWidth.value * 100}%`,
      height: `${PAGE_HEIGHT * 100}%`,
    },
  })),
)
</script>

<template>
  <div class="desk" :class="{ zoomed: focusIndex !== null }" :style="{ '--camera': `${cameraMs}ms` }">
    <div class="camera" :style="{ transform: cameraTransform }">
      <div v-for="(page, number) in pageViews" :key="page.url" class="page" :style="page.style">
        <img
          class="scan"
          :src="page.url"
          :alt="`${paper.citation}, page ${number + 1}`"
          draggable="false"
        />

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

    <p class="citation">{{ paper.citation }}</p>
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
  transition: opacity 400ms ease-out;
}

/* Out of the way while the camera is on the text. */
.zoomed .citation {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .camera,
  .underline,
  .citation {
    transition: none;
  }
}
</style>
