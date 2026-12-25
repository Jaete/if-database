'use client';

import { useId } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import { useCssHandles } from '@/hooks/useCssHandles';
import { moveTargets, readSlot, SHEET_SLOTS } from '@/lib/sheetItems';
import { PaperDollIcon } from '../../Icons';
import Block from '../Block';
import EditableText from '../EditableText';
import { DASH, formatNumber } from '../sheetData';
import CombatLine from './CombatLine';
import CopyEditor from './CopyEditor';
import Inventory from './Inventory';
import Notes from './Notes';
import ShopStrip from './ShopStrip';
import SlotPlate from './SlotPlate';
import SlotReader from './SlotReader';
import { useEquipmentPanel } from './useEquipmentPanel';
import { useEditing } from '../EditingContext';
import { useCombatNumbers } from '../useCombatNumbers';
import EquipmentPanelHandles from './handles';

interface IProps {
  player: IPublicPlayer;
}

// No celular a lista segue o corpo (cabeça aos pés) e os acessórios vão ao fim.
const NARROW_ORDER = [
  'head',
  'torso',
  'hand',
  'offhand',
  'legs',
  'feet',
  'accessory1',
  'accessory2',
];

/**
 * O painel de equipamento: os 8 espaços em volta do boneco, o leitor do item
 * ao lado (que acompanha o mouse e o foco, e tranca no clique), a bolsa com o
 * inventário e as Anotações. Em edição, só a staff mexe: tudo cai no rascunho
 * e a SaveBar grava.
 */
const EquipmentPanel = ({ player }: IProps) => {
  const handles = useCssHandles(EquipmentPanelHandles);
  const panel = useEquipmentPanel(player);
  const { value } = useEditing();
  const numbers = useCombatNumbers(player);
  const readerId = useId();
  const inlineId = useId();
  const ledgerId = useId();

  const { editable, slots } = panel;
  const gil = value('equipment.gil');

  const readerFor = (slot: (typeof SHEET_SLOTS)[number]['key'], id: string) => {
    const read = readSlot(slots[slot]);
    const occupiedBy =
      slot === 'offhand' && read.kind === 'empty' ? panel.holder : null;
    return (
      <SlotReader
        id={id}
        slot={slot}
        read={read}
        occupiedBy={occupiedBy}
        gone={read.kind === 'copy' && panel.gone.has(read.copy.itemId)}
        editable={editable}
        locked={panel.locked === slot}
        onUnlock={panel.unlock}
        onPick={panel.openPicker}
        onEdit={panel.openCopyEdit}
        onStow={panel.stow}
        onMove={panel.moveSlot}
        moveTargets={moveTargets(slots, slot)}
        onRemoveLegacy={panel.removeLegacy}
        numbers={numbers}
        ledgerId={ledgerId}
        ledgerOpen={panel.ledgerOpen}
        onToggleLedger={panel.toggleLedger}
      />
    );
  };

  const editing = panel.copyEdit;
  const editingRead = editing ? readSlot(slots[editing.slot]) : null;

  return (
    <div className={handles.sheetEquip}>
      <div className={handles.sheetEquipTop}>
        {panel.isOwner && (
          <p className={handles.sheetEquipOwner}>
            Para equipar ou mexer no inventário, fale com a staff.
          </p>
        )}
        <CombatLine
          playerName={player.name}
          numbers={numbers}
          editable={editable}
          ledgerId={ledgerId}
          ledgerOpen={panel.ledgerOpen}
          onToggleLedger={panel.toggleLedger}
          onPick={panel.openPicker}
        />
      </div>

      <div className={handles.sheetEquipStage}>
        <div className={handles.sheetDoll} data-listnav>
          {SHEET_SLOTS.map((s, i) => {
            const read = readSlot(slots[s.key]);
            const occupiedBy =
              s.key === 'offhand' && read.kind === 'empty'
                ? panel.holder
                : null;
            return (
              <div
                key={s.key}
                className={handles.sheetEquipCell}
                style={{
                  gridRow: Math.floor(i / 2) + 1,
                  gridColumn: i % 2 === 1 ? 3 : 1,
                  order: NARROW_ORDER.indexOf(s.key),
                }}
              >
                <SlotPlate
                  label={s.label}
                  read={read}
                  occupiedBy={occupiedBy}
                  gone={
                    read.kind === 'copy' && panel.gone.has(read.copy.itemId)
                  }
                  current={panel.shown === s.key}
                  locked={panel.locked === s.key}
                  counted={panel.ledgerOpen && numbers.countedSlots.has(s.key)}
                  right={i % 2 === 1}
                  readerId={readerId}
                  editable={editable}
                  onHover={() => panel.hover(s.key)}
                  onToggleLock={() => panel.toggleLock(s.key)}
                />
                {panel.shown === s.key && (
                  <div className={handles.sheetEquipInline}>
                    {readerFor(s.key, `${inlineId}-${s.key}`)}
                  </div>
                )}
              </div>
            );
          })}
          <div className={handles.sheetDollFigure} aria-hidden="true">
            <PaperDollIcon
              activeSlot={panel.shown}
              caSlots={panel.ledgerOpen ? [...numbers.countedSlots] : []}
            />
          </div>
        </div>

        <div className={handles.sheetEquipReader}>
          {readerFor(panel.shown, readerId)}
        </div>
      </div>

      <div className={handles.sheetEquipBag}>
        <Block title="Bolsa">
          <ShopStrip player={player} />
          <div className={handles.sheetPurse}>
            <div className={handles.sheetGil}>
              <span className={handles.sheetCaption}>Gil</span>
              <b className={handles.sheetGilValue}>
                <EditableText path="equipment.gil" label="Gil" as="number">
                  {typeof gil === 'number' ? formatNumber(gil) : DASH}
                </EditableText>
              </b>
            </div>
            <div className={handles.sheetBagRest}>
              <Inventory
                lines={panel.inventory}
                saved={panel.saved}
                gone={panel.gone}
                editable={editable}
                hasNotes={panel.backpack.trim().length > 0}
                onQty={panel.setQty}
                onUndo={panel.undoOut}
                onAdd={panel.openInventoryPicker}
                onEquip={panel.equipFromInventory}
              />
              <Notes
                text={panel.backpack}
                inventory={panel.inventory}
                onConvert={(lines, notes) => {
                  panel.writeInventory(lines);
                  panel.setNotes(notes);
                }}
              />
            </div>
          </div>
        </Block>
      </div>

      {editable && editing && editingRead?.kind === 'copy' && (
        <CopyEditor
          key={`${editing.slot}:${editing.remove}`}
          slot={editing.slot}
          copy={editingRead.copy}
          gone={panel.gone.has(editingRead.copy.itemId)}
          startRemoving={editing.remove}
          onApply={(next) => {
            panel.editCopy(editing.slot, next);
            panel.closeCopyEdit();
          }}
          onRemove={(keep) => {
            panel.clearSlot(editing.slot, keep);
            panel.closeCopyEdit();
          }}
          onSwap={() => {
            panel.closeCopyEdit();
            panel.openPicker(editing.slot);
          }}
          onClose={panel.closeCopyEdit}
        />
      )}
    </div>
  );
};

export default EquipmentPanel;
