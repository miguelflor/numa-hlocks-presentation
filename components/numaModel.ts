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

export interface QueueSnapshot {
  /** Thread ids in queue order, front first. Empty before the queue forms. */
  order: readonly number[]
  /** Thread that holds the lock, if any. */
  holder: number | null
  /** Handoffs performed so far, and how many of them crossed NUMA nodes. */
  handoffs: number
  remote: number
  caption: string
}

export type QueueAction =
  /** The queue takes this order; the front thread holds the lock. */
  | { kind: 'link'; order: readonly number[]; caption: string }
  /** The holder passes the lock to the next thread in line. */
  | { kind: 'handoff' }

function applyHandoff(state: QueueSnapshot): QueueSnapshot {
  if (state.holder === null) throw new Error('Nobody holds the lock to hand off')

  const next = state.order[state.order.indexOf(state.holder) + 1]
  if (next === undefined) throw new Error(`${THREADS[state.holder].label} is last in line`)

  const from = THREADS[state.holder]
  const to = THREADS[next]
  const crosses = from.node !== to.node

  return {
    ...state,
    holder: next,
    handoffs: state.handoffs + 1,
    remote: state.remote + (crosses ? 1 : 0),
    caption: `${from.label} hands the lock to ${to.label}: ${
      crosses ? 'it crosses the interconnect.' : 'same node, it stays local.'
    }`,
  }
}

/** Replays `actions` from `initial`; entry `i` is the state after `i` actions. */
export function buildQueueSnapshots(
  initial: QueueSnapshot,
  actions: readonly QueueAction[],
): QueueSnapshot[] {
  const snapshots = [initial]

  for (const action of actions) {
    const previous = snapshots[snapshots.length - 1]
    snapshots.push(
      action.kind === 'handoff'
        ? applyHandoff(previous)
        : {
            ...previous,
            order: action.order,
            holder: previous.holder ?? action.order[0] ?? null,
            caption: action.caption,
          },
    )
  }

  return snapshots
}

const ARRIVAL_ORDER = [0, 1, 2, 3] as const
/** Same threads, regrouped so that neighbours share a NUMA node. */
const GROUPED_ORDER = [0, 2, 1, 3] as const

const HANDOFFS: readonly QueueAction[] = [{ kind: 'handoff' }, { kind: 'handoff' }, { kind: 'handoff' }]

/** CLH on NUMA: the queue follows arrival order, so nodes alternate. */
export const PROBLEM = buildQueueSnapshots(
  {
    order: [],
    holder: null,
    handoffs: 0,
    remote: 0,
    caption: 'Four threads on two NUMA nodes. A CLH queue lines them up in arrival order.',
  },
  [
    {
      kind: 'link',
      order: ARRIVAL_ORDER,
      caption: 'A, B, C, D arrive in turn. A holds the lock; the others wait in line.',
    },
    ...HANDOFFS,
  ],
)

/** Same threads and arrival, but the line is regrouped by NUMA node. */
export const GROUPED = buildQueueSnapshots(
  {
    order: ARRIVAL_ORDER,
    holder: 0,
    handoffs: 0,
    remote: 0,
    caption: 'Same threads, same line: every handoff crosses nodes.',
  },
  [
    {
      kind: 'link',
      order: GROUPED_ORDER,
      caption: 'Regroup the line so threads from the same node sit together.',
    },
    ...HANDOFFS,
  ],
)
