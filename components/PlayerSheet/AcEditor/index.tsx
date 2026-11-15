'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  AC_ADJUSTMENT_LIMIT,
  AC_OVERRIDE_MAX,
  MAX_AC_ADJUSTMENTS,
  MAX_AC_ADJUSTMENT_REASON,
  MAX_AC_OVERRIDE_REASON,
  signed,
  type IAcAdjustment,
  type IArmorClass,
} from '@/lib/combatMath';
import { CloseIcon, PlusIcon, TrashIcon } from '../../Icons';
import AcLedger from '../AcLedger';
import AcEditorHandles from './handles';

interface IProps {
  playerName: string;
  adjustments: IAcAdjustment[];
  override: IAcAdjustment | null;
  /** A CA do equipamento sem ajustes: o valor de partida da CA fixada. */
  calculated: number | null;
  /** A conta como ficaria com estes ajustes e esta CA fixada. */
  preview: (
    adjustments: IAcAdjustment[],
    override: IAcAdjustment | null
  ) => IArmorClass;
  onApply: (
    adjustments: IAcAdjustment[],
    override: IAcAdjustment | null
  ) => void;
  onClose: () => void;
}

interface IRow {
  id: number;
  value: number;
  reason: string;
  touched: boolean;
}

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

/**
 * O editor de CA da staff, no molde do editor da cópia: ajustes (valor e
 * motivo) e a CA fixada, com a prévia da conta. Ajuste com valor 0 ou sem
 * motivo trava o "Aplicar". Os motivos aparecem para todos na ficha, e o
 * aviso diz isso. Nada grava: "Aplicar" muda o rascunho.
 */
const AcEditor = ({
  playerName,
  adjustments,
  override,
  calculated,
  preview,
  onApply,
  onClose,
}: IProps) => {
  const handles = useCssHandles(AcEditorHandles);
  const nextId = useRef(adjustments.length);
  const [rows, setRows] = useState<IRow[]>(() =>
    adjustments.map((a, id) => ({ id, ...a, touched: false }))
  );
  const [fixOn, setFixOn] = useState(override !== null);
  const [fixValue, setFixValue] = useState(override?.value ?? calculated ?? 10);
  const [fixReason, setFixReason] = useState(override?.reason ?? '');
  const [fixTouched, setFixTouched] = useState(false);
  const titleId = useId();
  const noteId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => opener?.focus?.({ preventScroll: true });
  }, []);

  // Sem CA calculada (ficha com armadura ou escudo em texto antigo) não há
  // conta para somar: só a CA fixada vale.
  const legacyBase = calculated === null;

  const rowError = (row: IRow): string | null => {
    if (!row.reason.trim()) return 'Escreva o motivo; ele aparece na ficha.';
    if (row.value === 0) {
      return 'Um ajuste de 0 não muda nada. Remova ou mude o valor.';
    }
    return null;
  };
  const fixError =
    fixOn && !fixReason.trim() ? 'A CA fixada precisa de motivo.' : null;
  const invalid = rows.some((r) => rowError(r) !== null) || fixError !== null;

  const valid = rows.filter((r) => rowError(r) === null);
  const cleanAdjustments = valid.map(({ value, reason }) => ({
    value,
    reason: reason.trim(),
  }));
  const cleanOverride =
    fixOn && fixReason.trim()
      ? { value: fixValue, reason: fixReason.trim() }
      : null;
  const result = preview(cleanAdjustments, cleanOverride);

  const patch = (id: number, change: Partial<IRow>) =>
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...change } : r)));

  const apply = () => {
    if (invalid) return;
    onApply(cleanAdjustments, cleanOverride);
  };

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

  const stepper = (
    label: string,
    value: number,
    min: number,
    max: number,
    onChange: (next: number) => void,
    show: (n: number) => string
  ) => (
    <span className={handles.sheetAcStep} role="group" aria-label={label}>
      <button
        type="button"
        className={handles.sheetAcStepBtn}
        aria-label="Menos um"
        onClick={() => onChange(clamp(value - 1, min, max))}
      >
        −
      </button>
      <output className={handles.sheetAcStepValue} aria-live="polite">
        {show(value)}
      </output>
      <button
        type="button"
        className={handles.sheetAcStepBtn}
        aria-label="Mais um"
        onClick={() => onChange(clamp(value + 1, min, max))}
      >
        +
      </button>
    </span>
  );

  const button = (
    text: string,
    onClick: () => void,
    variant: 'primary' | 'secondary',
    options: { disabled?: boolean; describedBy?: string; icon?: boolean } = {}
  ) => (
    <button
      type="button"
      className={`${handles.sheetAcBtn} ${applyModifiers(handles.sheetAcBtn, variant)}`}
      onClick={onClick}
      disabled={options.disabled}
      aria-describedby={options.describedBy}
    >
      {options.icon && <PlusIcon />}
      {text}
    </button>
  );

  return (
    <div
      className={handles.sheetAcScrim}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={handles.sheetAcEd}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
      >
        <div className={handles.sheetAcHead}>
          <div>
            <span className={handles.sheetAcKicker}>Combate · staff</span>
            <h3 className={handles.sheetAcTitle} id={titleId}>
              Ajustar a CA de {playerName}
            </h3>
          </div>
          <button
            type="button"
            className={handles.sheetAcClose}
            aria-label="Fechar"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        <div className={handles.sheetAcBody}>
          <p className={handles.sheetAcNote}>
            <b>Visível na ficha.</b> Os motivos dos ajustes e da CA fixada
            aparecem para todos que abrem a ficha, inclusive no fórum. Escreva
            como o jogador deve ler.
          </p>

          <div className={handles.sheetAcField}>
            <span className={handles.sheetAcLabel}>
              Ajustes <small>somam ao cálculo</small>
            </span>
            {legacyBase && (
              <span className={handles.sheetAcHelp}>
                Os ajustes só valem com a CA calculada. Esta ficha tem armadura
                ou escudo em texto antigo; troque pelo item do catálogo para
                usá-los. Por enquanto, só a CA fixada vale.
              </span>
            )}
            {rows.length === 0 ? (
              <p className={handles.sheetAcEmpty}>
                Nenhum ajuste. A CA é só a do equipamento.
              </p>
            ) : (
              <ul className={handles.sheetAcList}>
                {rows.map((row, i) => {
                  const error = row.touched ? rowError(row) : null;
                  const errorId = `${noteId}-e${row.id}`;
                  return (
                    <li key={row.id} className={handles.sheetAcRow}>
                      {stepper(
                        `Valor do ajuste ${i + 1}`,
                        row.value,
                        -AC_ADJUSTMENT_LIMIT,
                        AC_ADJUSTMENT_LIMIT,
                        (value) => patch(row.id, { value, touched: true }),
                        signed
                      )}
                      <input
                        className={handles.sheetAcInput}
                        type="text"
                        value={row.reason}
                        maxLength={MAX_AC_ADJUSTMENT_REASON}
                        placeholder="Motivo, ex.: Bênção de Kokar"
                        aria-label={`Motivo do ajuste ${i + 1}`}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? errorId : undefined}
                        onChange={(event) =>
                          patch(row.id, { reason: event.target.value })
                        }
                        onBlur={() => patch(row.id, { touched: true })}
                      />
                      <button
                        type="button"
                        className={handles.sheetAcDel}
                        aria-label={`Remover o ajuste ${row.reason || i + 1}`}
                        onClick={() =>
                          setRows((prev) => prev.filter((r) => r.id !== row.id))
                        }
                      >
                        <TrashIcon />
                      </button>
                      {error && (
                        <span className={handles.sheetAcErr} id={errorId}>
                          {error}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <span>
              {button(
                'Adicionar ajuste',
                () => {
                  nextId.current += 1;
                  setRows((prev) => [
                    ...prev,
                    {
                      id: nextId.current,
                      value: 1,
                      reason: '',
                      touched: false,
                    },
                  ]);
                },
                'secondary',
                {
                  disabled: legacyBase || rows.length >= MAX_AC_ADJUSTMENTS,
                  icon: true,
                }
              )}
            </span>
            <span className={handles.sheetAcHelp}>
              Regras condicionais (Postura de duelista, Akimbo e afins) entram
              aqui enquanto valem. No máximo {MAX_AC_ADJUSTMENTS} ajustes.
            </span>
          </div>

          <div className={handles.sheetAcField}>
            <span className={handles.sheetAcLabel}>CA fixada</span>
            <div
              className={`${handles.sheetAcFix}${fixOn ? ` ${applyModifiers(handles.sheetAcFix, 'on')}` : ''}`}
            >
              <label className={handles.sheetAcSwitchText}>
                <input
                  type="checkbox"
                  role="switch"
                  className={handles.sheetAcSwitch}
                  checked={fixOn}
                  onChange={(event) => setFixOn(event.target.checked)}
                />
                <span>
                  <b>Fixar a CA</b>
                  <br />
                  <span className={handles.sheetAcHelp}>
                    Vence o cálculo e os ajustes. A conta fica riscada no
                    detalhamento.
                  </span>
                </span>
              </label>
              {fixOn && (
                <div className={handles.sheetAcFixGrid}>
                  {stepper(
                    'CA fixada',
                    fixValue,
                    0,
                    AC_OVERRIDE_MAX,
                    setFixValue,
                    String
                  )}
                  <span>
                    <input
                      className={handles.sheetAcInput}
                      type="text"
                      value={fixReason}
                      maxLength={MAX_AC_OVERRIDE_REASON}
                      placeholder="Motivo, ex.: Maldição da Bruxa de Ossos"
                      aria-label="Motivo da CA fixada"
                      aria-invalid={fixTouched && fixError ? true : undefined}
                      aria-describedby={
                        fixTouched && fixError ? `${noteId}-fix` : undefined
                      }
                      onChange={(event) => setFixReason(event.target.value)}
                      onBlur={() => setFixTouched(true)}
                    />
                    {fixTouched && fixError && (
                      <span className={handles.sheetAcErr} id={`${noteId}-fix`}>
                        {fixError}
                      </span>
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className={handles.sheetAcField}>
            <span className={handles.sheetAcLabel}>Prévia</span>
            <div className={handles.sheetAcPreview} aria-live="polite">
              <div className={handles.sheetAcPreviewTop}>
                <span className={handles.sheetAcHelp}>
                  {result.override
                    ? 'Fixada; a conta continua visível, riscada'
                    : 'Equipamento, classe e ajustes'}
                </span>
                <b>
                  {result.override && result.calculated !== null && (
                    <s>{result.calculated}</s>
                  )}
                  {result.total}
                </b>
              </div>
              <AcLedger ac={result} stacked />
            </div>
          </div>
        </div>

        <div className={handles.sheetAcFoot}>
          {invalid && (
            <span className={handles.sheetAcHelp} id={noteId}>
              Cada ajuste precisa de valor e motivo.
            </span>
          )}
          <span className={handles.sheetAcGrow} />
          {button('Cancelar', onClose, 'secondary')}
          {button('Aplicar', apply, 'primary', {
            disabled: invalid,
            describedBy: invalid ? noteId : undefined,
          })}
        </div>
      </div>
    </div>
  );
};

export default AcEditor;
