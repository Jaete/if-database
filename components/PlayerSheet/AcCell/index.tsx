'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  PencilIcon,
} from '../../Icons';
import AcEditor from '../AcEditor';
import AcLedger from '../AcLedger';
import { useEditing } from '../EditingContext';
import { useCombatNumbers } from '../useCombatNumbers';
import AcCellHandles from './handles';

interface IProps {
  player: IPublicPlayer;
}

/**
 * A CA do cabeçalho: só leitura, calculada pelo equipamento. Toca ou clica
 * para abrir a mesma conta da tela Equipamento num popover. A staff em edição
 * ajusta a CA daqui também.
 */
const AcCell = ({ player }: IProps) => {
  const handles = useCssHandles(AcCellHandles);
  const { editable } = useEditing();
  const numbers = useCombatNumbers(player);
  const [open, setOpen] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const wasAdjusting = useRef(false);
  const popId = useId();
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    popRef.current?.focus({ preventScroll: true });
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // The editor was opened from the popover, which is gone by the time it
  // closes: hand focus back to the cell itself.
  useEffect(() => {
    if (adjusting) {
      wasAdjusting.current = true;
    } else if (wasAdjusting.current) {
      wasAdjusting.current = false;
      triggerRef.current?.focus({ preventScroll: true });
    }
  }, [adjusting]);

  const { ac, isStaff } = numbers;
  const legacy = ac.mode === 'legacy';
  const fixed = ac.mode === 'override';

  let note = 'calculada';
  let tone: 'warn' | 'info' | null = null;
  if (legacy) {
    note = isStaff ? 'digitada · troque a armadura' : 'digitada';
    tone = isStaff ? 'warn' : null;
  } else if (fixed) {
    note = 'fixada pela staff';
  } else if (isStaff && numbers.staleTyped !== null) {
    note = `a ficha dizia ${numbers.staleTyped}`;
    tone = 'info';
  }
  const noteClass = `${handles.sheetAcCellNote}${tone ? ` ${applyModifiers(handles.sheetAcCellNote, tone)}` : ''}`;
  const value = legacy && !fixed ? (ac.legacyValue ?? '—') : ac.total;

  const editor = editable && adjusting && (
    <AcEditor
      playerName={player.name}
      adjustments={numbers.adjustments}
      override={numbers.override}
      calculated={ac.calculated}
      preview={numbers.previewAc}
      onApply={(adjustments, override) => {
        numbers.setAcAdjustments(adjustments, override);
        setAdjusting(false);
      }}
      onClose={() => setAdjusting(false)}
    />
  );

  if (legacy && !fixed) {
    return (
      <div className={handles.sheetAcCell}>
        <span className={handles.sheetAcCellKey}>CA</span>
        <span className={handles.sheetAcCellValue}>{value}</span>
        <span className={noteClass}>{note}</span>
        {editable && (
          <button
            ref={triggerRef}
            type="button"
            className={handles.sheetAcPopBtn}
            onClick={() => setAdjusting(true)}
          >
            <PencilIcon />
            Ajustar CA
          </button>
        )}
        {editor}
      </div>
    );
  }

  return (
    <div className={handles.sheetAcCell} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={handles.sheetAcCellTrigger}
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        aria-haspopup="dialog"
        aria-label={`Classe de armadura ${value}, ${note}. Ver a conta`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={handles.sheetAcCellKey}>CA</span>
        <span className={handles.sheetAcCellValue}>
          {value}
          <span className={handles.sheetAcCellChev} aria-hidden="true">
            {open ? <ChevronUpIcon /> : <ChevronDownIcon />}
          </span>
        </span>
        <span className={noteClass}>{note}</span>
      </button>

      {open && (
        <div
          ref={popRef}
          id={popId}
          className={handles.sheetAcPop}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          tabIndex={-1}
        >
          <div className={handles.sheetAcPopHead}>
            <h3 className={handles.sheetAcPopTitle} id={titleId}>
              CA {ac.total}
              {fixed ? ' · fixada' : ''}
            </h3>
            <button
              type="button"
              className={handles.sheetAcPopClose}
              aria-label="Fechar"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus({ preventScroll: true });
              }}
            >
              <CloseIcon />
            </button>
          </div>
          <AcLedger ac={ac} stacked />
          <div className={handles.sheetAcPopFoot}>
            <span>Calculada pelo equipamento. Muda quando a ficha muda.</span>
            {editable && (
              <button
                type="button"
                className={handles.sheetAcPopBtn}
                onClick={() => {
                  setOpen(false);
                  setAdjusting(true);
                }}
              >
                <PencilIcon />
                Ajustar CA
              </button>
            )}
          </div>
        </div>
      )}

      {editor}
    </div>
  );
};

export default AcCell;
