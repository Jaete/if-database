'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { ItemSlot } from '@/db/items/item.d';
import { KIND_LABELS, tierBonus } from '@/lib/itemFormat';
import {
  MAX_CUSTOM_NAME,
  armorOf,
  bonusOf,
  copyLabel,
  damageOf,
  isEquippable,
  slotLabel,
  type ISlotCopy,
} from '@/lib/sheetItems';
import { CloseIcon, SwapIcon, TrashIcon } from '../../../Icons';
import ItemIcon from '../../../ItemIcon';
import ItemTier from '../../../ItemTier';
import CopyMarks from '../../CopyMarks';
import RefinePips from '../../RefinePips';
import CopyEditorHandles from './handles';

interface IProps {
  slot: ItemSlot;
  copy: ISlotCopy;
  gone: boolean;
  /** Abre já na confirmação de remover (o botão Remover do leitor). */
  startRemoving: boolean;
  onApply: (next: { refine: number; customName?: string }) => void;
  onRemove: (keep: boolean) => void;
  onSwap: () => void;
  onClose: () => void;
}

/**
 * Editor da cópia de um espaço: nome próprio e refino, com o resultado somado
 * à vista; ou remover o item do espaço (com a opção de guardá-lo no
 * inventário). Nada grava: "Aplicar" muda o rascunho.
 */
const CopyEditor = ({
  slot,
  copy,
  gone,
  startRemoving,
  onApply,
  onRemove,
  onSwap,
  onClose,
}: IProps) => {
  const handles = useCssHandles(CopyEditorHandles);
  const [refine, setRefine] = useState(copy.refine);
  const [custom, setCustom] = useState(copy.customName ?? '');
  const [removing, setRemoving] = useState(startRemoving);
  const [keep, setKeep] = useState(true);
  const titleId = useId();
  const refineLabelId = useId();
  const customId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const customRef = useRef<HTMLInputElement>(null);

  const { snapshot } = copy;
  const equippable = isEquippable(snapshot);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    (startRemoving ? dialogRef.current : customRef.current)?.focus();
    return () => opener?.focus?.({ preventScroll: true });
  }, [startRemoving]);

  // Esc fecha; Tab fica dentro do diálogo.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [tabindex="0"]'
    );
    if (!focusable || focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const base = snapshot.enhancementBonus ?? tierBonus(snapshot.tier);
  const result: { key: string; value: string; hint?: string }[] = [];
  if (snapshot.tier || refine > 0) {
    result.push({
      key: 'Bônus',
      value: `+${bonusOf(snapshot, refine)}`,
      hint: `${snapshot.tier ? `tier ${snapshot.tier} +${base}` : ''}${
        refine > 0 ? `${snapshot.tier ? ' + ' : ''}refino +${refine}` : ''
      }`,
    });
  }
  const damage = damageOf(snapshot, refine);
  if (damage) result.push({ key: 'Dano', value: damage });
  const armor = armorOf(snapshot, refine);
  if (armor) result.push({ key: 'CA', value: armor });

  const apply = () => {
    const name = custom.trim().slice(0, MAX_CUSTOM_NAME);
    onApply({ refine: equippable ? refine : 0, customName: name || undefined });
  };

  const button = (
    text: string,
    onClick: () => void,
    variant: 'primary' | 'secondary' | 'ghost' | 'danger',
    icon?: React.ReactNode
  ) => (
    <button
      type="button"
      className={`${handles.sheetCopyBtn} ${applyModifiers(handles.sheetCopyBtn, variant)}`}
      onClick={onClick}
    >
      {icon}
      {text}
    </button>
  );

  return (
    <div
      className={handles.sheetCopyScrim}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={handles.sheetCopyEd}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
      >
        <div className={handles.sheetCopyHead}>
          <ItemIcon icon={snapshot.icon} fallback={snapshot.banner} size="md" />
          <div>
            <span className={handles.sheetCopyKicker}>
              {slotLabel(slot)} · cópia
            </span>
            <h3 className={handles.sheetCopyTitle} id={titleId}>
              {snapshot.name}
            </h3>
            <div>
              <ItemTier tier={snapshot.tier} /> <CopyMarks gone={gone} />{' '}
              <span>{KIND_LABELS[snapshot.kind]}</span>
              {snapshot.twoHanded && <span> · Duas mãos</span>}
            </div>
          </div>
          <button
            type="button"
            className={handles.sheetCopyClose}
            aria-label="Fechar"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        <div className={handles.sheetCopyBody}>
          {gone && (
            <p className={handles.sheetCopyHelp}>
              Fora do catálogo: a ficha guardou a cópia completa. Dá para
              ajustar o nome e o refino, ou trocar o item.
            </p>
          )}
          <div className={handles.sheetCopyField}>
            <label htmlFor={customId}>Nome próprio</label>
            <input
              ref={customRef}
              id={customId}
              className={handles.sheetCopyInput}
              type="text"
              maxLength={MAX_CUSTOM_NAME}
              placeholder="Opcional, ex.: Vésper"
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
            />
            <span className={handles.sheetCopyHelp}>
              Aparece no lugar do nome. O nome do catálogo fica embaixo.
            </span>
          </div>
          {equippable && (
            <div className={handles.sheetCopyField}>
              <span id={refineLabelId}>Refino</span>
              <RefinePips
                value={refine}
                onChange={setRefine}
                labelledBy={refineLabelId}
              />
              <span className={handles.sheetCopyHelp}>
                Soma ao bônus de aprimoramento do tier, só nesta cópia.
              </span>
            </div>
          )}
          {result.length > 0 && (
            <dl className={handles.sheetCopyResult} aria-live="polite">
              {result.map((row) => (
                <div key={row.key} className={handles.sheetCopyResultRow}>
                  <dt>{row.key}</dt>
                  <dd>
                    <b>{row.value}</b>
                    {row.hint && <small>{row.hint}</small>}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {removing && (
            <div className={handles.sheetCopyConfirm} role="alert">
              <span>
                Tirar <b>{copyLabel(copy)}</b> do espaço{' '}
                {slotLabel(slot).toLowerCase()}?
              </span>
              <label className={handles.sheetCopyKeep}>
                <input
                  type="checkbox"
                  checked={keep}
                  onChange={(event) => setKeep(event.target.checked)}
                />
                Guardar no inventário
                {copy.refine || copy.customName
                  ? ' (com o refino e o nome)'
                  : ''}
              </label>
              <span className={handles.sheetCopyFoot}>
                {button('Manter', () => setRemoving(false), 'ghost')}
                {button(
                  'Remover do espaço',
                  () => onRemove(keep),
                  'danger',
                  <TrashIcon />
                )}
              </span>
            </div>
          )}
        </div>

        <div className={handles.sheetCopyFoot}>
          {!removing &&
            button('Remover', () => setRemoving(true), 'ghost', <TrashIcon />)}
          {button('Trocar', onSwap, 'ghost', <SwapIcon />)}
          <span className={handles.sheetCopyGrow} />
          {button('Cancelar', onClose, 'secondary')}
          {button('Aplicar', apply, 'primary')}
        </div>
      </div>
    </div>
  );
};

export default CopyEditor;
