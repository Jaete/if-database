'use client';

import { useState } from 'react';
import type { ItemSlot } from '@/db/items/item.d';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IArmorClass } from '@/lib/combatMath';
import { ChevronRightIcon, PencilIcon, SwapIcon } from '../../../Icons';
import AcEditor from '../../AcEditor';
import AcLedger from '../../AcLedger';
import type { ICombatNumbers } from '../../useCombatNumbers';
import Arm from './Arm';
import CombatLineHandles from './handles';

interface IProps {
  playerName: string;
  numbers: ICombatNumbers;
  /** Em edição pela staff: só então os botões que mudam algo aparecem. */
  editable: boolean;
  ledgerId: string;
  ledgerOpen: boolean;
  onToggleLedger: () => void;
  onPick: (slot: ItemSlot) => void;
}

/** "Cota de malha · 1 ajuste": de onde a CA calculada vem, em poucas palavras. */
const sourceSummary = (ac: IArmorClass): string => {
  const origins = ac.groups
    .filter((g) => !g.adjustment)
    .map((g) => (g.key === 'base' ? 'sem armadura' : g.name))
    .join(' · ');
  const adjustments = ac.groups.find((g) => g.adjustment)?.parts.length ?? 0;
  const text =
    origins.charAt(0).toUpperCase() +
    origins.slice(1) +
    (adjustments > 0
      ? ` · ${adjustments} ${adjustments === 1 ? 'ajuste' : 'ajustes'}`
      : '');
  return text;
};

/**
 * A linha de combate do topo do equipamento: a CA calculada (com a conta que
 * abre embaixo) e uma linha por mão, com dano, acerto e a conta de cada um.
 * Tudo sai do equipamento do rascunho; nada daqui é gravado. A staff, em
 * edição, ajusta a CA.
 */
const CombatLine = ({
  playerName,
  numbers,
  editable,
  ledgerId,
  ledgerOpen,
  onToggleLedger,
  onPick,
}: IProps) => {
  const handles = useCssHandles(CombatLineHandles);
  const [adjusting, setAdjusting] = useState(false);
  const { ac, isStaff } = numbers;
  const legacy = ac.mode === 'legacy';
  const fixed = ac.mode === 'override';

  const button = (
    text: string,
    icon: React.ReactNode,
    onClick: () => void,
    variant: 'secondary' | 'ghost'
  ) => (
    <button
      type="button"
      className={`${handles.sheetCombatBtn} ${applyModifiers(handles.sheetCombatBtn, variant)}`}
      onClick={onClick}
    >
      {icon}
      {text}
    </button>
  );

  const typedShown = ac.legacyValue ?? '—';

  return (
    <section className={handles.sheetCombat} aria-label="Combate">
      <div className={handles.sheetCombatCa}>
        <span className={handles.sheetCombatCap}>
          <i aria-hidden="true">◆</i>Classe de armadura
        </span>

        {legacy && !fixed ? (
          <>
            <div className={handles.sheetCombatRow}>
              <b className={handles.sheetCombatNum}>{typedShown}</b>
              <span
                className={`${handles.sheetCombatTag} ${applyModifiers(handles.sheetCombatTag, 'dash')}`}
              >
                digitada
              </span>
            </div>
            <p className={handles.sheetCombatSrc}>
              A armadura desta ficha ainda é texto:{' '}
              <b>{ac.legacyNames.join(', ')}</b>.
            </p>
            {isStaff ? (
              <>
                <p
                  className={`${handles.sheetCombatNote} ${applyModifiers(handles.sheetCombatNote, 'warn')}`}
                >
                  Converta a armadura para calcular a CA: troque o texto pelo
                  item do catálogo.
                </p>
                {editable && (
                  <div className={handles.sheetCombatActs}>
                    {numbers.legacySlot &&
                      button(
                        'Trocar pelo catálogo',
                        <SwapIcon />,
                        () => onPick(numbers.legacySlot as ItemSlot),
                        'secondary'
                      )}
                    {button(
                      'Ajustar CA',
                      <PencilIcon />,
                      () => setAdjusting(true),
                      'ghost'
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className={handles.sheetCombatSrc}>
                A CA calculada aparece quando a staff trocar a armadura pelo
                item do catálogo.
              </p>
            )}
          </>
        ) : (
          <>
            <div className={handles.sheetCombatRow}>
              <b
                className={`${handles.sheetCombatNum}${fixed ? ` ${applyModifiers(handles.sheetCombatNum, 'fixed')}` : ''}`}
              >
                {ac.total}
              </b>
              <span
                className={`${handles.sheetCombatTag}${fixed ? ` ${applyModifiers(handles.sheetCombatTag, 'gold')}` : ''}`}
              >
                {fixed ? 'fixada pela staff' : 'calculada'}
              </span>
            </div>
            {ac.override ? (
              <p className={handles.sheetCombatWhy}>
                {ac.override.reason}
                {ac.calculated !== null && (
                  <em> · calculada {ac.calculated}</em>
                )}
              </p>
            ) : (
              <p className={handles.sheetCombatSrc}>{sourceSummary(ac)}</p>
            )}
            {isStaff && numbers.staleTyped !== null && (
              <p
                className={`${handles.sheetCombatNote} ${applyModifiers(handles.sheetCombatNote, 'info')}`}
              >
                <b>A ficha dizia {numbers.staleTyped}.</b> Vale a calculada.
              </p>
            )}
            <div className={handles.sheetCombatActs}>
              {!legacy && (
                <button
                  type="button"
                  className={handles.sheetCombatDisc}
                  aria-expanded={ledgerOpen}
                  aria-controls={ledgerId}
                  onClick={onToggleLedger}
                >
                  <ChevronRightIcon aria-hidden="true" />
                  {ledgerOpen ? 'Fechar a conta' : 'Ver a conta'}
                </button>
              )}
              {editable &&
                numbers.staleTyped !== null &&
                button(
                  'Usar o cálculo',
                  null,
                  numbers.confirmCalculated,
                  'secondary'
                )}
              {editable &&
                button(
                  'Ajustar CA',
                  <PencilIcon />,
                  () => setAdjusting(true),
                  'ghost'
                )}
            </div>
          </>
        )}
      </div>

      <div className={handles.sheetCombatArms}>
        {numbers.hand && (
          <Arm
            slot="hand"
            entry={numbers.hand}
            line={numbers.hand.line}
            numbers={numbers}
            editable={editable}
          />
        )}
        {numbers.offhand && (
          <Arm
            slot="offhand"
            entry={numbers.offhand}
            line={numbers.offhand.line}
            numbers={numbers}
            editable={editable}
          />
        )}
        {numbers.unarmed && (
          <Arm
            slot={null}
            entry={null}
            line={numbers.unarmed}
            numbers={numbers}
            editable={editable}
          />
        )}
      </div>

      {!legacy && ledgerOpen && (
        <div
          id={ledgerId}
          className={handles.sheetCombatLedger}
          role="region"
          aria-label="Conta da CA"
        >
          <AcLedger ac={ac} />
        </div>
      )}

      {editable && adjusting && (
        <AcEditor
          playerName={playerName}
          adjustments={numbers.adjustments}
          override={numbers.override}
          calculated={numbers.ac.calculated}
          preview={numbers.previewAc}
          onApply={(adjustments, override) => {
            numbers.setAcAdjustments(adjustments, override);
            setAdjusting(false);
          }}
          onClose={() => setAdjusting(false)}
        />
      )}
    </section>
  );
};

export default CombatLine;
