'use client';

import { useState, type ReactNode } from 'react';
import type { ItemSlot } from '@/db/items/item.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import { slotLabel } from '@/lib/sheetItems';
import SlotMenuHandles from './handles';

interface IProps {
  /** Texto do botão: o que ele faz ("Equipar", "Mover"). */
  text: string;
  icon: ReactNode;
  /** Só os espaços onde o item cabe; com um só, o botão age direto. */
  slots: ItemSlot[];
  /** A classe do botão, que o dono do menu decide (inventário ou leitor). */
  triggerClassName: string;
  label: string;
  onChoose: (slot: ItemSlot) => void;
}

/**
 * Botão que leva o item a um espaço. Com mais de um espaço possível, abre uma
 * lista curta logo abaixo (Esc fecha); com um só, vai direto.
 */
const SlotMenu = ({
  text,
  icon,
  slots,
  triggerClassName,
  label,
  onChoose,
}: IProps) => {
  const handles = useCssHandles(SlotMenuHandles);
  const [open, setOpen] = useState(false);
  if (slots.length === 0) return null;

  const choose = (slot: ItemSlot) => {
    setOpen(false);
    onChoose(slot);
  };

  return (
    <>
      <button
        type="button"
        className={triggerClassName}
        aria-label={`${text} ${label}`}
        aria-haspopup={slots.length > 1 ? 'menu' : undefined}
        aria-expanded={slots.length > 1 ? open : undefined}
        onClick={() => (slots.length === 1 ? choose(slots[0]) : setOpen(!open))}
      >
        {icon}
        {text}
      </button>
      {open && slots.length > 1 && (
        <div
          className={handles.sheetSlotMenu}
          role="menu"
          aria-label={`${text} ${label} em`}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              setOpen(false);
            }
          }}
        >
          {slots.map((slot) => (
            <button
              key={slot}
              type="button"
              role="menuitem"
              className={handles.sheetSlotMenuItem}
              onClick={() => choose(slot)}
            >
              {slotLabel(slot)}
            </button>
          ))}
        </div>
      )}
    </>
  );
};

export default SlotMenu;
