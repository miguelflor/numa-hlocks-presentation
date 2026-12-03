/*
 * Tiny CLH benchmark used only to produce the `perf stat` example on the "perf"
 * slide (data/perf/*.txt). Threads are pinned to CPUs 0..n-1.
 *
 *   gcc -std=gnu11 -O2 -g -I<numa-hlocks>/include scripts/perf-demo.c \
 *       <numa-hlocks>/build/libnuma_hlock.a -lnuma -pthread -o /tmp/perf-demo
 *   perf stat -e task-clock,cpu_core/cycles/,cpu_core/instructions/,\
 *       cpu_core/L1-dcache-load-misses/,cpu_core/cache-misses/ /tmp/perf-demo N
 *
 * (cpu_core/ is the performance-core PMU of a hybrid Intel CPU; on the EPYC
 * the events are just cycles, instructions, ...)
 */
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <numa_hlocks/lock.h>

#define TOTAL_ACQS 10000000L

typedef struct { Lock *lock; long iters; int cpu; long *counter; } Worker;

static void *work(void *arg)
{
    Worker *w = arg;
    cpu_set_t set;
    CPU_ZERO(&set);
    CPU_SET(w->cpu, &set);
    pthread_setaffinity_np(pthread_self(), sizeof set, &set);
    for (long i = 0; i < w->iters; i++) {
        lock_acquire(w->lock);
        (*w->counter)++;
        lock_release(w->lock);
    }
    return NULL;
}

int main(int argc, char **argv)
{
    int n = atoi(argv[1]);
    long counter = 0;
    Lock *lock = clh_lock_new();
    Worker workers[64];
    pthread_t threads[64];
    for (int i = 0; i < n; i++) {
        workers[i] = (Worker){lock, TOTAL_ACQS / n, i, &counter};
        pthread_create(&threads[i], NULL, work, &workers[i]);
    }
    for (int i = 0; i < n; i++)
        pthread_join(threads[i], NULL);
    printf("threads=%d counter=%ld\n", n, counter);
    return 0;
}
