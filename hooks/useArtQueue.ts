'use client';

import { useEffect, useRef, useState } from 'react';
import type { IArtJob } from '@/lib/raceExternalArt';
import { isConvertibleUrl } from '@/lib/raceDoc/art';
import { convertArtJob } from '@/lib/artConvert';

export type TArtStatus = 'queue' | 'run' | 'ok' | 'fail' | 'ext';

export interface IArtItem extends IArtJob {
  status: TArtStatus;
  /** Stored url once converted. */
  stored?: string;
  error?: string;
}

/**
 * Converts race arts one request at a time (the server takes one image per
 * call). Only public https links are converted; anything else stays as an external item.
 */
export function useArtQueue() {
  const [items, setItems] = useState<IArtItem[]>([]);
  const [running, setRunning] = useState(false);
  const alive = useRef(true);
  // Slug of the last `start`, reused by `retryFailed`.
  const slugRef = useRef('');

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const patch = (where: string, change: Partial<IArtItem>) =>
    setItems((prev) =>
      prev.map((item) => (item.where === where ? { ...item, ...change } : item))
    );

  /** Resolves with how many arts were converted. */
  const run = async (slug: string, jobs: IArtJob[]): Promise<number> => {
    setRunning(true);
    let converted = 0;
    for (const job of jobs) {
      if (!alive.current) return converted;
      patch(job.where, { status: 'run', error: undefined });
      const result = await convertArtJob(slug, job);
      if (!alive.current) return converted;
      if ('stored' in result) {
        converted += 1;
        patch(job.where, { status: 'ok', stored: result.stored });
      } else {
        patch(job.where, { status: 'fail', error: result.error });
      }
    }
    setRunning(false);
    return converted;
  };

  /** Loads the list and converts every convertible item, in order. */
  const start = (
    slug: string,
    jobs: (IArtJob & { convertible?: boolean })[]
  ) => {
    slugRef.current = slug;
    // The server flags what it can convert; the URL check is the fallback.
    const ok = (job: { url: string; convertible?: boolean }) =>
      job.convertible ?? isConvertibleUrl(job.url);
    setItems(
      jobs.map((job) => ({
        where: job.where,
        url: job.url,
        label: job.label,
        status: ok(job) ? 'queue' : 'ext',
      }))
    );
    return run(slug, jobs.filter(ok));
  };

  /** Runs again only the items that failed. */
  const retryFailed = () =>
    run(
      slugRef.current,
      items.filter((item) => item.status === 'fail')
    );

  const done = items.filter((item) => item.status === 'ok').length;
  const failed = items.filter((item) => item.status === 'fail').length;
  const convertible = items.filter((item) => item.status !== 'ext').length;
  const queued = items.filter((item) => item.status === 'queue').length;
  const external = items.length - convertible;
  const current = items.findIndex((item) => item.status === 'run');

  return {
    items,
    running,
    start,
    retryFailed,
    done,
    failed,
    queued,
    external,
    convertible,
    /** 1-based position of the running item among the convertible ones. */
    position: current < 0 ? 0 : done + failed + 1,
  };
}
