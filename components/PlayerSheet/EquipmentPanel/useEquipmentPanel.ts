'use client';

import { useState } from 'react';
import type { ItemSlot } from '@/db/items/item.d';
import type { IPublicPlayer } from '@/db/players/publicFields';
import {
  addToInventory,
  lineKey,
  planEquipFromInventory,
  planMoveSlot,
  planStow,
  readInventory,
  readSlot,
  setLineQty,
  SLOT_KEYS,
  type IMovePlan,
  twoHandedHolder,
  type IInventoryLine,
} from '@/lib/sheetItems';
import { sheetSounds } from '@/lib/sheetSounds';
import { useCatalogRequest } from '../CatalogLayerContext';
import { useEditing } from '../EditingContext';
import { useLevelUp } from '../LevelUpContext';
import { useEquipmentDraft } from '../useEquipmentDraft';

/** O editor da cópia de um espaço: aberto direto na confirmação de remover, ou não. */
export interface ICopyEdit {
  slot: ItemSlot;
  remove: boolean;
}

/**
 * Estado do painel de equipamento: qual espaço o leitor mostra (o que está sob
 * o mouse ou o foco, ou o que foi trancado por clique), o editor da cópia e as
 * ações que mexem no rascunho (esvaziar espaço, quantidade, desfazer).
 */
export const useEquipmentPanel = (player: IPublicPlayer) => {
  const { editable, setField } = useEditing();
  const { access } = useLevelUp();
  const layer = useCatalogRequest();
  const { slots, inventory, backpack } = useEquipmentDraft();

  const [hovered, setHovered] = useState<ItemSlot>('hand');
  const [locked, setLocked] = useState<ItemSlot | null>(null);
  const [copyEdit, setCopyEdit] = useState<ICopyEdit | null>(null);
  // A conta da CA aberta: as placas que entram nela ganham a borda dourada.
  const [ledgerOpen, setLedgerOpen] = useState(false);
  // Quanto cada linha tinha antes de ir a 0, para o "Desfazer".
  const [lastQty, setLastQty] = useState<Record<string, number>>({});

  const shown = locked ?? hovered;
  const gone = new Set(player.itemsGone ?? []);
  const saved = new Map(
    readInventory(player.equipment?.inventory).map((l) => [lineKey(l), l])
  );

  const writeInventory = (lines: IInventoryLine[]) =>
    setField('equipment.inventory', lines);

  const setQty = (line: IInventoryLine, qty: number) => {
    const key = lineKey(line);
    if (qty <= 0 && line.qty > 0) {
      setLastQty((prev) => ({ ...prev, [key]: line.qty }));
    }
    writeInventory(setLineQty(inventory, key, qty));
  };

  /** Tira a cópia do espaço; com `keep`, ela vai para o inventário. */
  const clearSlot = (slot: ItemSlot, keep: boolean) => {
    const read = readSlot(slots[slot]);
    setField(`equipment.${slot}`, null);
    if (keep && read.kind === 'copy') {
      writeInventory(
        addToInventory(inventory, {
          itemId: read.copy.itemId,
          snapshot: read.copy.snapshot,
          qty: 1,
          refine: read.copy.refine,
          customName: read.copy.customName,
        })
      );
    }
    sheetSounds.play('crumple');
  };

  /** Grava no rascunho só o que o movimento mudou. */
  const applyMove = (plan: IMovePlan) => {
    for (const key of SLOT_KEYS) {
      const next = plan.equipment[key] ?? null;
      if (JSON.stringify(next) !== JSON.stringify(slots[key] ?? null)) {
        setField(`equipment.${key}`, next);
      }
    }
    writeInventory(plan.inventory);
    sheetSounds.play('stampLight');
  };

  /** Uma unidade da linha vai para o espaço; o que estava lá volta à mochila. */
  const equipFromInventory = (line: IInventoryLine, slot: ItemSlot) => {
    const plan = planEquipFromInventory(slots, inventory, lineKey(line), slot);
    if (!plan) return;
    applyMove(plan);
    setLocked(slot);
    setHovered(slot);
  };

  const stow = (slot: ItemSlot) => {
    const plan = planStow(slots, inventory, slot);
    if (plan) applyMove(plan);
  };

  const moveSlot = (from: ItemSlot, to: ItemSlot) => {
    const plan = planMoveSlot(slots, inventory, from, to);
    if (!plan) return;
    applyMove(plan);
    setLocked(to);
    setHovered(to);
  };

  const editCopy = (
    slot: ItemSlot,
    next: { refine: number; customName?: string }
  ) => {
    const read = readSlot(slots[slot]);
    if (read.kind !== 'copy') return;
    setField(`equipment.${slot}`, {
      itemId: read.copy.itemId,
      snapshot: read.copy.snapshot,
      refine: next.refine,
      ...(next.customName ? { customName: next.customName } : {}),
    });
  };

  return {
    editable,
    isOwner: access.isOwner,
    slots,
    inventory,
    backpack,
    gone,
    saved,
    shown,
    locked,
    holder: twoHandedHolder(slots),
    hover: setHovered,
    toggleLock: (slot: ItemSlot) =>
      setLocked((prev) => (prev === slot ? null : slot)),
    unlock: () => setLocked(null),
    ledgerOpen,
    toggleLedger: () => setLedgerOpen((open) => !open),
    copyEdit,
    openCopyEdit: (slot: ItemSlot, remove = false) =>
      setCopyEdit({ slot, remove }),
    closeCopyEdit: () => setCopyEdit(null),
    openPicker: (slot: ItemSlot) => layer.open({ kind: 'item-slot', slot }),
    openInventoryPicker: () => layer.open({ kind: 'inventory' }),
    setQty,
    undoOut: (line: IInventoryLine) =>
      setQty(
        line,
        lastQty[lineKey(line)] ?? saved.get(lineKey(line))?.qty ?? 1
      ),
    clearSlot,
    equipFromInventory,
    stow,
    moveSlot,
    editCopy,
    writeInventory,
    setNotes: (text: string) => setField('equipment.backpack', text),
    removeLegacy: (slot: ItemSlot) => {
      setField(`equipment.${slot}`, null);
      sheetSounds.play('crumple');
    },
  };
};
