'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  copyTitle,
  ruleLine,
  type ISlotCopy,
  type SlotRead,
} from '@/lib/sheetItems';
import ItemIcon from '../../../ItemIcon';
import ItemTier from '../../../ItemTier';
import CopyMarks from '../../CopyMarks';
import SlotPlateHandles from './handles';

interface IProps {
  label: string;
  read: SlotRead;
  /** A arma de duas mãos que ocupa a mão secundária. */
  occupiedBy: ISlotCopy | null;
  gone: boolean;
  /** O leitor mostra este espaço agora (mouse, foco ou tranca). */
  current: boolean;
  /** O painel está trancado neste espaço. */
  locked: boolean;
  /** Com a conta da CA aberta: este espaço entra na CA (borda dourada). */
  counted: boolean;
  right: boolean;
  readerId: string;
  editable: boolean;
  onHover: () => void;
  onToggleLock: () => void;
}

/**
 * A placa de um espaço: ícone, nome, tier, refino e a linha de regra (dano, CA
 * ou efeito curto). Passar o mouse ou focar leva o leitor a ela; clicar (ou
 * Enter, ou tocar) tranca o leitor nela.
 */
const SlotPlate = ({
  label,
  read,
  occupiedBy,
  gone,
  current,
  locked,
  counted,
  right,
  readerId,
  editable,
  onHover,
  onToggleLock,
}: IProps) => {
  const handles = useCssHandles(SlotPlateHandles);
  const m = (mod: string) => ` ${applyModifiers(handles.sheetEquipSlot, mod)}`;

  let modifiers = '';
  if (right) modifiers += m('right');
  if (current) modifiers += m('current');
  if (locked) modifiers += m('locked');
  if (counted) modifiers += m('ca');
  if (read.kind === 'empty') {
    modifiers += occupiedBy ? m('occupied') : m('empty');
    if (!occupiedBy && editable) modifiers += m('add');
  }
  if (read.kind === 'copy' && gone) modifiers += m('gone');

  let main;
  let chips = null;
  if (read.kind === 'copy') {
    const { copy } = read;
    const rule = ruleLine(copy.snapshot, copy.refine);
    chips = (
      <span className={handles.sheetEquipSlotChips}>
        <ItemTier tier={copy.snapshot.tier} />
        <CopyMarks refine={copy.refine} />
      </span>
    );
    main = (
      <>
        <ItemIcon
          icon={copy.snapshot.icon}
          fallback={copy.snapshot.banner}
          size="sm"
        />
        <span className={handles.sheetEquipSlotName}>
          <b>{copyTitle(copy)}</b>
          <small className={handles.sheetEquipSlotSub}>
            {gone ? (
              <CopyMarks gone />
            ) : copy.customName ? (
              copy.snapshot.name
            ) : (
              rule
            )}
          </small>
        </span>
      </>
    );
  } else if (read.kind === 'legacy') {
    main = (
      <span className={handles.sheetEquipSlotName}>
        <b>{read.name}</b>
        <small className={handles.sheetEquipSlotSub}>ficha antiga</small>
      </span>
    );
  } else if (occupiedBy) {
    main = (
      <span className={handles.sheetEquipSlotName}>
        <b>ocupada por {copyTitle(occupiedBy)}</b>
        <small className={handles.sheetEquipSlotSub}>arma de duas mãos</small>
      </span>
    );
  } else {
    main = (
      <span className={handles.sheetEquipSlotName}>
        <b>{editable ? '+ Equipar' : 'Vazio'}</b>
      </span>
    );
  }

  return (
    <button
      type="button"
      className={`${handles.sheetEquipSlot}${modifiers}`}
      data-opt
      aria-pressed={locked}
      aria-controls={readerId}
      onFocus={onHover}
      onMouseEnter={onHover}
      onClick={onToggleLock}
    >
      <span className={handles.sheetEquipSlotCap}>
        {label}
        {chips}
      </span>
      <span className={handles.sheetEquipSlotMain}>{main}</span>
    </button>
  );
};

export default SlotPlate;
