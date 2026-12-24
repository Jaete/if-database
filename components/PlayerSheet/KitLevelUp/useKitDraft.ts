'use client';

import { useEffect, useState } from 'react';
import type { IKitLevelPlan } from '@/lib/levelUp';
import { initialDraft, reconcileDraft, type IKitDraft } from '@/lib/kitDraft';

/** Kept for the session: leaving the screen does not lose what was picked. */
export const useKitDraft = (
  plan: IKitLevelPlan,
  playerId: string,
  editing: boolean
) => {
  const key = `kit-draft:${playerId}:${plan.level}:${editing ? 'edit' : 'new'}`;
  const [draft, setDraft] = useState<IKitDraft>(() => {
    try {
      const saved = sessionStorage.getItem(key);
      if (saved) {
        const kept = { ...initialDraft(plan, editing), slots: '' };
        return reconcileDraft(plan, { ...kept, ...JSON.parse(saved) }, editing);
      }
    } catch {
      // Storage blocked: the draft lives in memory only.
    }
    return initialDraft(plan, editing);
  });

  // The plan is read again after a conflict: judge the draft against it.
  const [judged, setJudged] = useState(plan);
  if (judged !== plan) {
    setJudged(plan);
    setDraft((prev) => reconcileDraft(plan, prev, editing));
  }

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(draft));
    } catch {
      // Same as above.
    }
  }, [key, draft]);

  const patch = (next: Partial<IKitDraft>) =>
    setDraft((prev) => ({ ...prev, ...next }));
  const clear = () => {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Same as above.
    }
  };
  return { draft, patch, setDraft, clear };
};
