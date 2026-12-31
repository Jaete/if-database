'use client';

import { useEffect, useState } from 'react';
import { classNameMap } from '@/lib/compendiumDoc';
import type ISpell from '@/db/spells/spell.d';

interface IEntry {
  request: Promise<ISpell | null>;
  /** Set once it arrives; `null` when there is no such spell. */
  spell?: ISpell | null;
}

/** What was already asked for while this class is open. */
export interface ISpellCache {
  spells: Map<string, IEntry>;
  classNames?: Promise<Record<string, string> | null>;
}

export const newSpellCache = (): ISpellCache => ({ spells: new Map() });

function load(cache: ISpellCache, slug: string): IEntry {
  const known = cache.spells.get(slug);
  if (known) return known;
  const entry: IEntry = {
    request: fetch(`/api/spells/${encodeURIComponent(slug)}`).then((res) => {
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<ISpell>;
    }),
  };
  cache.spells.set(slug, entry);
  entry.request.then(
    (spell) => {
      entry.spell = spell;
    },
    // A failure is not kept: opening it again asks again.
    () => cache.spells.delete(slug)
  );
  return entry;
}

interface IState {
  slug: string;
  spell: ISpell | null;
  failed?: boolean;
}

/** A grimoire spell by slug, with its neighbours loaded ahead. */
export function useSpell(
  cache: ISpellCache,
  slug: string,
  neighbours: (string | undefined)[]
) {
  const [state, setState] = useState<IState | null>(null);
  const [classNames, setClassNames] = useState<Record<string, string> | null>(
    null
  );

  useEffect(() => {
    let alive = true;
    load(cache, slug).request.then(
      (spell) => alive && setState({ slug, spell }),
      () => alive && setState({ slug, spell: null, failed: true })
    );
    return () => {
      alive = false;
    };
  }, [cache, slug]);

  const [previous, next] = neighbours;
  useEffect(() => {
    if (previous) load(cache, previous);
    if (next) load(cache, next);
  }, [cache, previous, next]);

  useEffect(() => {
    let alive = true;
    cache.classNames ??= fetch('/api/classes/options')
      .then((res) => (res.ok ? res.json() : null))
      .then((options) => (options ? classNameMap(options) : null))
      // Without the names, the sheet falls back to the forum's text.
      .catch(() => null);
    cache.classNames.then((names) => alive && setClassNames(names));
    return () => {
      alive = false;
    };
  }, [cache]);

  const arrived = cache.spells.get(slug)?.spell;
  const current = state?.slug === slug ? state : null;
  const spell = current ? current.spell : (arrived ?? null);
  return {
    spell,
    classNames,
    loading: !current && arrived === undefined,
    failed: !!current?.failed,
  };
}
