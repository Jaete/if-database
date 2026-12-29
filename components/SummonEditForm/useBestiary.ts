'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { IAttachedMonster, ISummon } from '@/db/summons/summon';
import { fromMonster } from '@/lib/summon/fromMonster';

export interface IMonsterRow {
  _id: string;
  slug: string;
  name: string;
  image?: string;
}

export interface IBestiary {
  /** Null until the index arrives. */
  index: IMonsterRow[] | null;
  /** The sheets the forms of the draft point to, by form id. */
  byForm: Record<string, IAttachedMonster>;
  failed: boolean;
}

/** The Bestiary the form reads: its index, and the sheets the forms follow. */
export const useBestiary = (draft: ISummon): IBestiary => {
  const [index, setIndex] = useState<IMonsterRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [sheets, setSheets] = useState<Record<string, IAttachedMonster>>({});
  const asked = useRef(new Set<string>());

  useEffect(() => {
    fetch('/api/monsters?view=index')
      .then((response) => {
        if (!response.ok) throw new Error(response.statusText);
        return response.json();
      })
      .then(setIndex)
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    if (!index) return;
    for (const form of draft.forms) {
      const id = form.monster?.id;
      if (!id || asked.current.has(id)) continue;
      const row = index.find((m) => String(m._id) === id);
      if (!row) continue;
      asked.current.add(id);
      fetch(`/api/monsters/${row.slug}`)
        .then((response) => {
          if (!response.ok) throw new Error(response.statusText);
          return response.json();
        })
        .then((monster) =>
          setSheets((all) => ({ ...all, [id]: fromMonster(monster) }))
        )
        .catch(() => {
          asked.current.delete(id);
          setFailed(true);
        });
    }
  }, [index, draft.forms]);

  const byForm = useMemo(
    () =>
      Object.fromEntries(
        draft.forms.flatMap((form) => {
          const sheet = form.monster && sheets[form.monster.id];
          return sheet ? [[form.id, sheet] as const] : [];
        })
      ),
    [draft.forms, sheets]
  );

  return { index, byForm, failed };
};
