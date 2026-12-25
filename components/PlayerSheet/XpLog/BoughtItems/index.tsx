'use client';

import { useState } from 'react';
import type { IEventView } from '@/services/levelUp.service';
import { useCssHandles } from '@/hooks/useCssHandles';
import { formatNumber } from '../../sheetData';
import XpLogHandles from '../handles';

interface IProps {
  items: NonNullable<IEventView['items']>;
}

const SHOWN = 4;

/** What one purchase bought, with the cost of each line. */
const BoughtItems = ({ items }: IProps) => {
  const handles = useCssHandles(XpLogHandles);
  // "Ver mais" only when it hides two lines or more.
  const [all, setAll] = useState(items.length <= SHOWN + 1);
  const shown = all ? items : items.slice(0, SHOWN);

  return (
    <span className={handles.sheetXpLogItems}>
      {shown.map((item) => (
        <span key={item.itemId} className={handles.sheetXpLogBought}>
          <span>
            {item.name} <b>×{item.qty}</b>
          </span>
          <span>{formatNumber((item.packs ?? 0) * (item.price ?? 0))} gil</span>
        </span>
      ))}
      {!all && (
        <button
          type="button"
          className={handles.sheetXpLogAll}
          onClick={() => setAll(true)}
        >
          Ver mais {items.length - SHOWN} itens
        </button>
      )}
    </span>
  );
};

export default BoughtItems;
