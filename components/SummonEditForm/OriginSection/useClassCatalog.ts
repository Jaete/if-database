'use client';

import { useEffect, useState } from 'react';

export interface ICatalogClass {
  slug: string;
  name: string;
  archetypes: { slug: string; name: string }[];
}

interface IRawClass {
  slug: string;
  name: string;
  archetypes?: { slug: string; name: string }[];
  kit?: { archetypes?: { id: string; name: string }[] };
}

/**
 * The classes and their archetypes, from the same two places the server looks
 * in to say whether an origin exists. `null` while loading or if it failed.
 */
export const useClassCatalog = () => {
  const [classes, setClasses] = useState<ICatalogClass[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const response = await fetch('/api/classes');
        if (!response.ok) throw new Error('classes');
        const raw = (await response.json()) as IRawClass[];
        const list = raw
          .map((klass) => {
            const archetypes = new Map<string, string>();
            for (const a of klass.kit?.archetypes ?? []) {
              archetypes.set(a.id, a.name);
            }
            for (const a of klass.archetypes ?? []) {
              archetypes.set(a.slug, a.name);
            }
            return {
              slug: klass.slug,
              name: klass.name,
              archetypes: [...archetypes]
                .map(([slug, name]) => ({ slug, name }))
                .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        if (alive) setClasses(list);
      } catch (error) {
        console.error('Failed to load classes:', error);
        if (alive) setFailed(true);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, []);

  return { classes, failed };
};
