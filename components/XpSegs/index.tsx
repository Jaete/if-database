'use client';

import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { xpProgress, xpToNext } from '@/lib/xp';
import XpSegsHandles from './handles';
import '@/styles/components/xpReceipt.scss';

interface IProps {
  /** Sealed level and XP pool (counted from the start of that level). */
  level: number;
  pool: number;
  /** XP being granted; may be negative (the sheet's correction). */
  total: number;
  /** Level captions under the bar (the sheet shows them, the group rows not). */
  labels?: boolean;
}

/**
 * The segmented XP bar: one segment per level the grant covers, the part
 * already earned dimmed and the new part bright. Negative totals draw a
 * hatched bar instead (the level never drops).
 */
const XpSegs = ({ level, pool, total, labels = false }: IProps) => {
  const handles = useCssHandles(XpSegsHandles);
  const before = xpProgress(level, pool);
  const after = xpProgress(level, pool + total);
  const ups = after.earned - before.earned;

  const segN = Math.max(1, ups + 1);
  const segs: ReactNode[] = [];
  if (after.into < 0) {
    const cap = xpToNext(before.earned) ?? 1;
    segs.push(
      <span
        key="neg"
        className={`${handles.luGrantSegs}--neg`}
        style={{ flex: 1 }}
      >
        <i style={{ width: `${Math.min(1, -after.into / cap) * 100}%` }} />
      </span>
    );
  } else {
    for (let i = 0; i < segN; i += 1) {
      const cap = xpToNext(before.earned + i) ?? Math.max(1, after.into);
      const from = i === 0 ? before.into : 0;
      const to = i === segN - 1 ? after.into : cap;
      segs.push(
        <span
          key={i}
          className={i > 0 ? `${handles.luGrantSegs}--up` : undefined}
          style={{ flex: segN > 3 ? 1 : cap }}
        >
          <i
            data-was
            style={{ width: `${(Math.max(0, from) / cap) * 100}%` }}
          />
          <i
            style={{
              left: `${(Math.max(0, from) / cap) * 100}%`,
              width: `${(Math.max(0, to - Math.max(0, from)) / cap) * 100}%`,
            }}
          />
        </span>
      );
    }
  }

  return (
    <>
      <div className={handles.luGrantSegs}>{segs}</div>
      {labels && (
        <div className={handles.luGrantSegLabels}>
          {Array.from({ length: segN }, (_, i) => (
            <span
              key={i}
              style={{
                flex: segN > 3 ? 1 : (xpToNext(before.earned + i) ?? 1),
              }}
            >
              nv {before.earned + i}
            </span>
          ))}
        </div>
      )}
    </>
  );
};

export default XpSegs;
