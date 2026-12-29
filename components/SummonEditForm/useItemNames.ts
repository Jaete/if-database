'use client';

import { useEffect, useState } from 'react';

export interface IItemName {
  slug: string;
  name: string;
}

/** The names of the item catalog, to suggest a link. Free text works alone. */
export const useItemNames = (wanted: boolean) => {
  const [items, setItems] = useState<IItemName[]>([]);

  useEffect(() => {
    if (!wanted) return;
    fetch('/api/items')
      .then((response) => (response.ok ? response.json() : null))
      .then((catalog) =>
        setItems(
          (catalog?.items ?? []).map(({ slug, name }: IItemName) => ({
            slug,
            name,
          }))
        )
      )
      .catch(() => {});
  }, [wanted]);

  return items;
};
