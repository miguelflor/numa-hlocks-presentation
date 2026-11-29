import type { PaperData } from '../components/paperTypes'

/**
 * Rectangles come from `scripts/pdf-highlights.py --page 9`. Pages 1-8 only fly
 * past, so they are small JPEGs; page 9 is zoomed into and needs the resolution:
 *
 *   pdftoppm -hide-annotations -r 110 -jpeg -singlefile -f N -l N paper/11823285_84.pdf public/papers/luchangco-2006/page-N
 *   pdftoppm -hide-annotations -r 300 -png  -singlefile -f 9 -l 9 paper/11823285_84.pdf public/papers/luchangco-2006/page-9
 */
const PAGE_COUNT = 9
const DIR = 'papers/luchangco-2006'

export default {
  citation: 'V. Luchangco, D. Nussbaum, N. Shavit, 2006 · Euro-Par, LNCS 4128',
  pages: Array.from({ length: PAGE_COUNT }, (_, i) =>
    i + 1 === PAGE_COUNT ? `${DIR}/page-${i + 1}.png` : `${DIR}/page-${i + 1}.jpg`,
  ),
  aspect: 0.6515,
  scrollTo: 9,
  marks: [
    {
      // "the separation between HCLH, HBO and (somewhat surprisingly) CLH is minimal"
      page: 9,
      rects: [
        { x: 48.64, y: 65.43, w: 41.87, h: 1.66 },
        { x: 9.41, y: 67.24, w: 42.75, h: 1.66 },
      ],
    },
  ],
} satisfies PaperData
