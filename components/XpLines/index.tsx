'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { CloseIcon } from '../Icons';
import XpLinesHandles from './handles';
import '@/styles/components/xpReceipt.scss';

export interface IXpLineItem {
  label: string;
  /** Already formatted (with sign, or a range). */
  amount: string;
  negative?: boolean;
  /** Small caption under the label. */
  note?: string;
}

interface IProps {
  items: IXpLineItem[];
  emptyText: string;
  onRemove: (index: number) => void;
}

/** The lines of the XP receipt, each removable. */
const XpLines = ({ items, emptyText, onRemove }: IProps) => {
  const handles = useCssHandles(XpLinesHandles);
  return (
    <ul className={handles.luGrantLines}>
      {items.length ? (
        items.map((item, i) => (
          <li key={i}>
            <span>
              {item.label}
              {item.note && <small>{item.note}</small>}
            </span>
            <b
              className={
                item.negative ? `${handles.luGrantLines}--neg` : undefined
              }
            >
              {item.amount}
            </b>
            <button
              type="button"
              aria-label={`Remover ${item.label}`}
              onClick={() => onRemove(i)}
            >
              <CloseIcon width={13} height={13} />
            </button>
          </li>
        ))
      ) : (
        <li data-empty>{emptyText}</li>
      )}
    </ul>
  );
};

export default XpLines;
