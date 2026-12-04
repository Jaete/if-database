'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import {
  INVENTORY_GROUPS,
  copyTitle,
  groupOf,
  lineKey,
  packOf,
  ruleLine,
  slotsFor,
  type IInventoryLine,
} from '@/lib/sheetItems';
import type { ItemSlot } from '@/db/items/item.d';
import { PlusIcon, SwapIcon } from '../../../Icons';
import ItemIcon from '../../../ItemIcon';
import ItemTier from '../../../ItemTier';
import CopyMarks from '../../CopyMarks';
import QtyStepper from '../../QtyStepper';
import SlotMenu from '../SlotMenu';
import InventoryHandles from './handles';

interface IProps {
  lines: IInventoryLine[];
  /** As linhas como estão gravadas, para marcar o que é novo ou mudou. */
  saved: ReadonlyMap<string, IInventoryLine>;
  gone: ReadonlySet<string>;
  editable: boolean;
  /** A mochila antiga ainda tem texto: o vazio explica onde ele está. */
  hasNotes: boolean;
  onQty: (line: IInventoryLine, qty: number) => void;
  onUndo: (line: IInventoryLine) => void;
  onAdd: () => void;
  onEquip: (line: IInventoryLine, slot: ItemSlot) => void;
}

/** O inventário: linhas agrupadas por tipo, com quantidade. */
const Inventory = ({
  lines,
  saved,
  gone,
  editable,
  hasNotes,
  onQty,
  onUndo,
  onAdd,
  onEquip,
}: IProps) => {
  const handles = useCssHandles(InventoryHandles);
  const live = lines.filter((l) => l.qty > 0);
  const units = live.reduce((sum, l) => sum + l.qty, 0);
  const addButton = (
    <button type="button" className={handles.sheetInvAdd} onClick={onAdd}>
      <PlusIcon />
      Adicionar pelo catálogo
    </button>
  );

  const row = (line: IInventoryLine) => {
    const key = lineKey(line);
    const before = saved.get(key);
    const out = line.qty <= 0;
    const state = out
      ? 'out'
      : !before
        ? 'new'
        : before.qty !== line.qty
          ? 'chg'
          : '';
    const isGone = gone.has(line.itemId);
    const rule = ruleLine(line.snapshot, line.refine ?? 0);
    const pack = packOf(line.snapshot);
    const title = copyTitle(line);
    const fitsSlots = slotsFor(line.snapshot);
    const isCopy = !!line.refine || !!line.customName;
    const sub = [
      isCopy
        ? `${line.snapshot.name}${line.refine ? ` +${line.refine}` : ''} · cópia guardada`
        : '',
      rule,
      pack > 1 && !line.customName ? `pacote de ${pack}` : '',
    ].filter(Boolean);

    return (
      <li
        key={key}
        className={`${handles.sheetInvRow}${
          state ? ` ${applyModifiers(handles.sheetInvRow, state)}` : ''
        }`}
      >
        <ItemIcon
          icon={line.snapshot.icon}
          fallback={line.snapshot.banner}
          size="sm"
        />
        <span className={handles.sheetInvName}>
          <span className={handles.sheetInvTop}>
            <b>{title}</b>
            <ItemTier tier={line.snapshot.tier} />
            <CopyMarks refine={line.refine} gone={isGone} />
          </span>
          {sub.length > 0 && (
            <small className={handles.sheetInvSub}>{sub.join(' · ')}</small>
          )}
          {editable && !out && fitsSlots.length > 0 && (
            <div className={handles.sheetInvActs}>
              <SlotMenu
                text="Equipar"
                icon={<SwapIcon />}
                slots={fitsSlots}
                label={title}
                triggerClassName={`${handles.sheetInvBtn} ${applyModifiers(handles.sheetInvBtn, 'secondary')}`}
                onChoose={(slot) => onEquip(line, slot)}
              />
            </div>
          )}
        </span>
        {out ? (
          <span className={handles.sheetInvOut}>
            Sai ao salvar
            <button
              type="button"
              className={handles.sheetInvUndo}
              onClick={() => onUndo(line)}
            >
              Desfazer
            </button>
          </span>
        ) : editable ? (
          <QtyStepper
            value={line.qty}
            min={0}
            label={`Quantidade de ${title}`}
            onChange={(next) => onQty(line, next)}
          />
        ) : (
          <span className={handles.sheetInvQty}>×{line.qty}</span>
        )}
      </li>
    );
  };

  return (
    <section className={handles.sheetInv}>
      <div className={handles.sheetInvHead}>
        <h4>Inventário</h4>
        <span className={handles.sheetInvCount}>
          {plural(live.length, 'item', 'itens')} · {units} unid.
        </span>
        {editable && lines.length > 0 && addButton}
      </div>
      {lines.length === 0 ? (
        <div className={handles.sheetInvEmpty}>
          <p>
            {hasNotes
              ? 'Inventário vazio. A mochila desta ficha ainda é o texto das Anotações, abaixo.'
              : 'Nada no inventário.'}
          </p>
          {editable && addButton}
        </div>
      ) : (
        INVENTORY_GROUPS.map(({ key, label }) => {
          const group = lines.filter((l) => groupOf(l) === key);
          if (group.length === 0) return null;
          return (
            <section key={key} className={handles.sheetInvGroup}>
              <h5 className={handles.sheetInvGroupHead}>
                {label}
                <span>{group.filter((l) => l.qty > 0).length}</span>
              </h5>
              <ul className={handles.sheetInvList}>{group.map(row)}</ul>
            </section>
          );
        })
      )}
    </section>
  );
};

export default Inventory;
