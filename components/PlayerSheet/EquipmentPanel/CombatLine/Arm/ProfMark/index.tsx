'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { formatModifier } from '@/lib/stats';
import ProfMarkHandles from './handles';

interface IProps {
  weaponName: string;
  categoryName: string;
  /** O texto livre das proficiências em armas, como a ficha o tem. */
  weaponText: string;
  proficiencyBonus: number;
  /** A arma é reconhecida pelas proficiências da ficha. */
  recognized: boolean;
  /** A decisão gravada pela staff para a categoria, ou null. */
  decision: boolean | null;
  isStaff: boolean;
  /** Em modo de edição: só aí os botões da staff aparecem. */
  editable: boolean;
  onDecide: (decision: boolean | null) => void;
}

/**
 * O "proficiência?" ao lado do acerto: as proficiências da ficha não
 * reconheceram a arma e o acerto vai sem o bônus. Todos veem a
 * marca; só a staff, em edição, decide ("É proficiente" / "Não é"), e a
 * decisão vale para a categoria inteira, sem mexer no texto livre.
 */
const ProfMark = ({
  weaponName,
  categoryName,
  weaponText,
  proficiencyBonus,
  recognized,
  decision,
  isStaff,
  editable,
  onDecide,
}: IProps) => {
  const handles = useCssHandles(ProfMarkHandles);
  const [open, setOpen] = useState(false);
  const popId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !rootRef.current?.contains(event.target as Node)
      ) {
        if (event instanceof KeyboardEvent) event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, [open]);

  if (decision !== null) {
    if (!isStaff || !editable) return null;
    return (
      <span className={handles.sheetProfDone}>
        {decision
          ? 'Proficiência confirmada pela staff'
          : 'Sem proficiência, confirmado pela staff'}{' '}
        ·{' '}
        <button
          type="button"
          className={handles.sheetProfUndo}
          onClick={() => onDecide(null)}
        >
          desfazer
        </button>
      </span>
    );
  }
  if (recognized) return null;

  return (
    <span className={handles.sheetProfQ} ref={rootRef}>
      <button
        type="button"
        className={handles.sheetProfBtn}
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        proficiência?
      </button>
      {open && (
        <span
          id={popId}
          className={handles.sheetProfPop}
          role="dialog"
          aria-label={`Proficiência em ${categoryName}`}
        >
          <span>
            Não achamos <strong>{weaponName}</strong> nas proficiências da
            ficha. O acerto está <strong>sem</strong> o bônus de proficiência (
            {formatModifier(proficiencyBonus)}).
            {isStaff &&
              ` A decisão da staff vale para a categoria inteira (${categoryName.toLowerCase()}).`}
          </span>
          {isStaff && (
            <span className={handles.sheetProfSrc}>
              {weaponText || 'Nada escrito à mão na ficha.'}
            </span>
          )}
          {isStaff && editable ? (
            <span className={handles.sheetProfActs}>
              <button
                type="button"
                className={`${handles.sheetProfBtnAct} ${applyModifiers(handles.sheetProfBtnAct, 'secondary')}`}
                onClick={() => {
                  onDecide(true);
                  setOpen(false);
                }}
              >
                É proficiente
              </button>
              <button
                type="button"
                className={`${handles.sheetProfBtnAct} ${applyModifiers(handles.sheetProfBtnAct, 'ghost')}`}
                onClick={() => {
                  onDecide(false);
                  setOpen(false);
                }}
              >
                Não é
              </button>
            </span>
          ) : (
            <small>
              {isStaff
                ? 'Entre no modo de edição para confirmar.'
                : 'A staff vai conferir.'}
            </small>
          )}
        </span>
      )}
    </span>
  );
};

export default ProfMark;
