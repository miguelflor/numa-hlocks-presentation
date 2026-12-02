import clhCsv from '../data/clh_bench_times.csv?raw'
import hclhCsv from '../data/hclh_bench_times.csv?raw'
import pthreadCsv from '../data/pthread_bench_times.csv?raw'
import { okRows, parseCsv } from './chart'

/** Lock comparison results (threads split across both sockets), per thread count. */

export const PLACEMENT = 'split'
export const THREADS = [2, 4, 8, 16, 32, 64] as const

export interface LockResult {
  name: string
  note: string
  color: string
  /** Throughput in Mops/s, one entry per THREADS. */
  mops: readonly number[]
  /** Share of handoffs that passed the lock to the other socket, in %. */
  remotePct: readonly number[]
}

function loadLock(name: string, note: string, color: string, csv: string): LockResult {
  const rows = new Map(
    okRows(csv)
      .filter(row => row.placement === PLACEMENT)
      .map(row => [Number(row.threads), row]),
  )
  const perThread = THREADS.map((t) => {
    const row = rows.get(t)
    if (!row)
      throw new Error(`${name}: no ${PLACEMENT} result for ${t} threads`)
    const local = Number(row.avg_local)
    const remote = Number(row.avg_remote)
    return { mops: Number(row.mops_per_s), remotePct: (remote / (local + remote)) * 100 }
  })
  return {
    name,
    note,
    color,
    mops: perThread.map(p => p.mops),
    remotePct: perThread.map(p => p.remotePct),
  }
}

export const CLH = loadLock('CLH', 'flat FIFO queue', '#eb6834', clhCsv)
export const HCLH = loadLock('HCLH', 'best delay per count', '#2a78d6', hclhCsv)
export const PTHREAD = loadLock('pthread_mutex_t', 'baseline', '#1baf7a', pthreadCsv)

/** HCLH throughput over CLH, one entry per THREADS. */
export const SPEEDUPS = THREADS.map((_, i) => HCLH.mops[i] / CLH.mops[i])

export interface ThroughputPoint {
  threads: number
  mops: number
}

/** Every finished run of one placement, by thread count (counts may differ per placement). */
function placementSeries(csv: string, placement: string): ThroughputPoint[] {
  return okRows(csv)
    .filter(row => row.placement === placement)
    .map(row => ({ threads: Number(row.threads), mops: Number(row.mops_per_s) }))
    .sort((a, b) => a.threads - b.threads)
}

/** CLH with every thread on one socket (UMA) and split across both (NUMA). */
export const CLH_UMA = placementSeries(clhCsv, 'one-socket')
export const CLH_NUMA = placementSeries(clhCsv, PLACEMENT)
/** pthread_mutex_t with threads split across both sockets. */
export const PTHREAD_NUMA = placementSeries(pthreadCsv, PLACEMENT)

// ---------------------------------------------------------------------------
// EPYC 7343 topology (the CCD slides)
// ---------------------------------------------------------------------------

export const CORES_PER_CCD = 4
export const CCD_COUNT = 4

/**
 * CCDs used on the busiest socket. Threads go round-robin over `sockets`
 * sockets and fill the cores of each socket in order (as `place_threads` in
 * the benchmarks does).
 */
export const ccdsPerSocket = (threads: number, sockets = 1) =>
  Math.min(CCD_COUNT, Math.ceil(Math.ceil(threads / sockets) / CORES_PER_CCD))

// ---------------------------------------------------------------------------
// How the comparison was run (the benchmark slides)
// ---------------------------------------------------------------------------

export type Placement = 'split' | 'one-socket'

/** One row of a comparison CSV, finished or skipped. */
export interface BenchRow {
  placement: Placement
  threads: number
  itersPerThread: number
  ok: boolean
}

const benchRows = (csv: string): BenchRow[] =>
  parseCsv(csv).map(row => ({
    placement: row.placement as Placement,
    threads: Number(row.threads),
    itersPerThread: Number(row.iters_per_thread),
    ok: row.status === 'ok',
  }))

const COMPARISON_ROWS = [clhCsv, hclhCsv, pthreadCsv].map(benchRows)

/**
 * Lock acquisitions per run: the fixed total that the threads split between
 * them. Every row of every lock must agree, or the throughputs aren't comparable.
 */
export const TOTAL_ACQS = (() => {
  const totals = new Set(COMPARISON_ROWS.flat().map(row => row.threads * row.itersPerThread))
  if (totals.size !== 1)
    throw new Error(`lock comparison CSVs disagree on the total acquisitions: ${[...totals].join(', ')}`)
  return [...totals][0]
})()

/** Every thread count and placement the comparison was run with (the same for all three locks). */
export const SWEEP_ROWS: readonly BenchRow[] = COMPARISON_ROWS[0]

/**
 * HCLH combining delay at every thread count it was run with, in µs, from both
 * placements (1 thread only runs on one socket). Tuned on the split placement
 * and reused for one socket, so the two must agree.
 */
export const HCLH_DELAYS = (() => {
  const delays = new Map<number, number>()
  for (const row of okRows(hclhCsv)) {
    const threads = Number(row.threads)
    const us = Number(row.wait_ns) / 1000
    if (delays.has(threads) && delays.get(threads) !== us)
      throw new Error(`HCLH: placements disagree on the delay for ${threads} threads`)
    delays.set(threads, us)
  }
  return [...delays].sort(([a], [b]) => a - b).map(([threads, us]) => ({ threads, us }))
})()
