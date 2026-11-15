'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { ItemSlot } from '@/db/items/item.d';
import {
  copyLabel,
  slotLabel,
  type ISlotCopy,
  type SlotRead,
} from '@/lib/sheetItems';
import {
  ArchiveIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  SwapIcon,
  TrashIcon,
} from '../../../Icons';
import SlotMenu from '../SlotMenu';
import ItemReader from '../../ItemReader';
import type { ICombatNumbers } from '../../useCombatNumbers';
import SlotCalc from './Calc';
import SlotReaderHandles from './handles';

interface IProps {
  id: string;
  slot: ItemSlot;
  read: SlotRead;
  occupiedBy: ISlotCopy | null;
  gone: boolean;
  editable: boolean;
  locked: boolean;
  onUnlock: () => void;
  onPick: (slot: ItemSlot) => void;
  onEdit: (slot: ItemSlot, remove?: boolean) => void;
  onStow: (slot: ItemSlot) => void;
  onMove: (from: ItemSlot, to: ItemSlot) => void;
  /** Para onde a cópia pode ir direto, sem passar pela mochila. */
  moveTargets: ItemSlot[];
  onRemoveLegacy: (slot: ItemSlot) => void;
  numbers: ICombatNumbers;
  ledgerId: string;
  ledgerOpen: boolean;
  onToggleLedger: () => void;
}

/**
 * O leitor de um espaço (a coluna ao lado do boneco, ou dentro da placa no
 * celular). Faz a ponte entre o estado do espaço (cópia, texto de ficha
 * antiga, ocupado, vazio) e o leitor de item.
 */
const SlotReader = ({
  id,
  slot,
  read,
  occupiedBy,
  gone,
  editable,
  locked,
  onUnlock,
  onPick,
  onEdit,
  onStow,
  onMove,
  moveTargets,
  onRemoveLegacy,
  numbers,
  ledgerId,
  ledgerOpen,
  onToggleLedger,
}: IProps) => {
  const handles = useCssHandles(SlotReaderHandles);
  const headingId = `${id}-title`;
  const label = slotLabel(slot);

  const button = (
    text: string,
    icon: ReactNode,
    onClick: () => void,
    variant: 'primary' | 'secondary' | 'ghost' = 'secondary'
  ) => (
    <button
      type="button"
      className={`${handles.sheetSlotBtn} ${applyModifiers(handles.sheetSlotBtn, variant)}`}
      onClick={onClick}
    >
      {icon}
      {text}
    </button>
  );

  const lock = locked && (
    <button
      type="button"
      className={handles.sheetSlotLock}
      onClick={onUnlock}
      title="O painel não acompanha o mouse enquanto estiver trancado"
    >
      <LockIcon />
      Trancado · Destrancar
    </button>
  );

  if (read.kind === 'copy') {
    const { copy } = read;
    return (
      <div id={id}>
        <ItemReader
          headingId={headingId}
          kicker={label}
          snapshot={copy.snapshot}
          refine={copy.refine}
          customName={copy.customName}
          gone={gone}
          lock={lock}
          calc={
            <SlotCalc
              slot={slot}
              copy={copy}
              numbers={numbers}
              ledgerId={ledgerId}
              ledgerOpen={ledgerOpen}
              onToggleLedger={onToggleLedger}
            />
          }
          note={
            gone
              ? `Este item saiu do catálogo. A ficha guardou a cópia completa, então nada se perdeu.${
                  editable
                    ? ' Troque pelo catálogo se houver um equivalente.'
                    : ''
                }`
              : undefined
          }
          actions={
            editable ? (
              <>
                {button('Trocar', <SwapIcon />, () => onPick(slot))}
                {button('Editar cópia', <PencilIcon />, () => onEdit(slot))}
                {button('Guardar na mochila', <ArchiveIcon />, () =>
                  onStow(slot)
                )}
                <SlotMenu
                  text="Mover"
                  icon={<SwapIcon />}
                  slots={moveTargets}
                  label={copyLabel(copy)}
                  triggerClassName={`${handles.sheetSlotBtn} ${applyModifiers(handles.sheetSlotBtn, 'secondary')}`}
                  onChoose={(to) => onMove(slot, to)}
                />
                {button(
                  'Remover',
                  <TrashIcon />,
                  () => onEdit(slot, true),
                  'ghost'
                )}
              </>
            ) : gone ? undefined : (
              <a
                className={handles.sheetSlotLink}
                href={`/items?item=${encodeURIComponent(copy.snapshot.slug)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Ver no catálogo
              </a>
            )
          }
        />
      </div>
    );
  }

  let body: ReactNode;
  let title: string;
  if (read.kind === 'legacy') {
    title = read.name;
    body = (
      <>
        {read.description && (
          <p className={handles.sheetSlotText}>{read.description}</p>
        )}
        <p className={handles.sheetSlotNote}>
          Texto da ficha antiga: o espaço guardava só o nome.
          {slot === 'torso' || slot === 'offhand'
            ? ` Enquanto este espaço for texto, a CA não é calculada: vale a digitada (${numbers.typedAc ?? '—'}).`
            : ' Não entra em conta nenhuma.'}
          {editable
            ? slot === 'torso' || slot === 'offhand'
              ? ' Troque pelo item do catálogo para a CA sair do equipamento.'
              : ' Equipar um item do catálogo substitui este texto.'
            : ''}
        </p>
        {editable && (
          <div className={handles.sheetSlotActs}>
            {button('Trocar pelo catálogo', <SwapIcon />, () => onPick(slot))}
            {button(
              'Remover',
              <TrashIcon />,
              () => onRemoveLegacy(slot),
              'ghost'
            )}
          </div>
        )}
      </>
    );
  } else if (occupiedBy) {
    title = 'Ocupada';
    body = (
      <>
        <p className={handles.sheetSlotNote}>
          {copyLabel(occupiedBy)} usa as duas mãos. Para equipar algo aqui, a
          arma sai da mão principal.
        </p>
        {editable && (
          <div className={handles.sheetSlotActs}>
            {button('Equipar na mão secundária', <SwapIcon />, () =>
              onPick(slot)
            )}
          </div>
        )}
      </>
    );
  } else {
    title = 'Espaço vazio';
    body = (
      <>
        <p className={handles.sheetSlotText}>
          {editable
            ? 'Escolha um item do catálogo para este espaço.'
            : 'Nenhum item equipado neste espaço.'}
        </p>
        {editable && (
          <div className={handles.sheetSlotActs}>
            {button(
              'Equipar pelo catálogo',
              <PlusIcon />,
              () => onPick(slot),
              'primary'
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <section
      id={id}
      className={handles.sheetSlotReader}
      aria-labelledby={headingId}
    >
      <span className={handles.sheetSlotKicker}>{label}</span>
      {lock}
      <h3 className={handles.sheetSlotTitle} id={headingId}>
        {title}
      </h3>
      {body}
    </section>
  );
};

export default SlotReader;
