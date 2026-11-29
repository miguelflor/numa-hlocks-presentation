/** Shared types for the `Paper` component and the data files in `papers/`. */

/** A rectangle in percent of the page: (0, 0) is the top-left corner. */
export interface PaperRect {
  x: number
  y: number
  w: number
  h: number
}

export interface PaperMark {
  /** 1-based page the phrase is on. */
  page: number
  /** One rectangle per text line; a phrase that wraps has several. */
  rects: readonly PaperRect[]
}

export interface PaperData {
  /** Short reference printed next to the pages. */
  citation: string
  /** Page images, in order, relative to `public/`. */
  pages: readonly string[]
  /** Page width divided by page height (every page has the same size). */
  aspect: number
  /** Page the camera scrolls to before zooming into the marks. */
  scrollTo: number
  marks: readonly PaperMark[]
}
