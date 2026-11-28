import type { Point } from './geometry'

/** Stage and panel geometry shared by the NUMA slides, in px. */
export const STAGE_W = 920
export const STAGE_H = 340
export const PANEL_W = 380
export const PANEL_H = 320
export const PANEL_Y = 10
export const PANEL_X = [20, 520] as const

export const nodeHue = (node: number): number => (node === 0 ? 215 : 335)

/** Horizontal centre of a NUMA node's panel. */
export const nodeCenterX = (node: number): number => PANEL_X[node] + PANEL_W / 2

export interface Thread {
  label: string
  /** NUMA node the thread's CPU belongs to. */
  node: 0 | 1
  /** Where the thread's CPU is drawn. */
  position: Point
}

/** Index in this list is the thread id used by queue orders below. */
export const THREADS: readonly Thread[] = [
  { label: 'A', node: 0, position: { x: nodeCenterX(0), y: 110 } },
  { label: 'B', node: 1, position: { x: nodeCenterX(1), y: 110 } },
  { label: 'C', node: 0, position: { x: nodeCenterX(0), y: 240 } },
  { label: 'D', node: 1, position: { x: nodeCenterX(1), y: 240 } },
]

/** One click of a NUMA queue slide. */
export interface QueueScene {
  /** Thread ids in queue order, front first. Empty before the queue forms. */
  order: readonly number[]
  caption: string
}

const ARRIVAL_ORDER = [0, 1, 2, 3] as const
/** Same threads, regrouped so that neighbours share a NUMA node. */
const GROUPED_ORDER = [0, 2, 1, 3] as const

/**
 * CLH on NUMA: the queue first follows arrival order, so nodes alternate;
 * then it is regrouped so neighbours share a node.
 */
export const SCENES: readonly QueueScene[] = [
  { order: [], caption: 'Four threads, two on each NUMA node.' },
  {
    order: ARRIVAL_ORDER,
    caption: 'A, B, C, D arrive in order, and 3 spins cross the interconnect.',
  },
  {
    order: GROUPED_ORDER,
    caption: 'If we reorganize the connection, we can reduce the number of handoffs.',
  },
]
