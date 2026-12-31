'use client';

import { useMemo } from 'react';
import {
  buildCatalog,
  isCatalogView,
  type ICatalog,
  type ICatalogInput,
} from '@/lib/classView/catalog';
import type { IRepItem } from '@/lib/classView/screen';

export interface IScreenCatalog extends ICatalog {
  /** The item read beside the list; only in the rows view. */
  selected?: IRepItem;
}

interface IInput extends Omit<ICatalogInput, 'page'> {
  chapter: string;
  /** Key of the chosen item; the first one stands in for it. */
  chosen?: string;
}

/** The model of the catalog page on screen, or null on the other pages. */
export function useCatalog({
  chapter,
  chosen,
  view,
  items,
  query,
  filters,
  group,
  level,
  arc,
  keepEmpty,
}: IInput): IScreenCatalog | null {
  const catalog = useMemo(
    () =>
      isCatalogView(chapter)
        ? buildCatalog({
            view,
            items,
            page: chapter,
            query,
            filters,
            group,
            level,
            arc,
            keepEmpty,
          })
        : null,
    [chapter, view, items, query, filters, group, level, arc, keepEmpty]
  );
  return (
    catalog && {
      ...catalog,
      selected: catalog.seq.find((i) => i.key === chosen) ?? catalog.seq[0],
    }
  );
}
