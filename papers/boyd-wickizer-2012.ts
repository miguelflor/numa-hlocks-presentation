import type { PaperData } from '../components/paperTypes'

/**
 * Rectangles come from `scripts/pdf-highlights.py --page 9`. Pages 2-8 only fly
 * past, so they are small JPEGs; pages 1 (header) and 9 (marked phrase) are
 * zoomed into and need the resolution:
 *
 *   pdftoppm -hide-annotations -r 90  -jpeg -singlefile -f N -l N paper/boyd-wickizer-locks.pdf public/papers/boyd-wickizer-2012/page-N
 *   pdftoppm -hide-annotations -r 300 -png  -singlefile -f N -l N paper/boyd-wickizer-locks.pdf public/papers/boyd-wickizer-2012/page-N   # N = 1, 9
 */
const PAGE_COUNT = 9
/** Pages the camera zooms into. */
const SHARP_PAGES = [1, PAGE_COUNT]
const DIR = 'papers/boyd-wickizer-2012'

export default {
  citation: 'S. Boyd-Wickizer, M. F. Kaashoek, R. Morris, N. Zeldovich, 2012 · Linux Symposium',
  pages: Array.from({ length: PAGE_COUNT }, (_, i) =>
    SHARP_PAGES.includes(i + 1) ? `${DIR}/page-${i + 1}.png` : `${DIR}/page-${i + 1}.jpg`,
  ),
  aspect: 0.7727,
  // Title, authors and affiliation, measured by eye on page 1.
  header: { x: 19, y: 9, w: 65, h: 9.5 },
  marks: [
    {
      // "the HCLH lock improves performance of the CLH lock by only 2%, and is not shown"
      page: 9,
      rects: [
        { x: 32.47, y: 79.81, w: 18.07, h: 1.48 },
        { x: 10.34, y: 81.52, w: 40.2, h: 1.48 },
        { x: 10.34, y: 83.23, w: 5.55, h: 1.48 },
      ],
    },
  ],
} satisfies PaperData
