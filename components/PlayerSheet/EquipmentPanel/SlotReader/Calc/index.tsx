'use client';

import type { ItemSlot } from '@/db/items/item.d';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { signed } from '@/lib/combatMath';
import { copyTitle, type ISlotCopy } from '@/lib/sheetItems';
import CalcEquation, {
  attackTerms,
  damageTerms,
  groupTerms,
} from '../../../CalcEquation';
import type { ICombatNumbers } from '../../../useCombatNumbers';
import SlotCalcHandles from './handles';

interface IProps {
  slot: ItemSlot;
  copy: ISlotCopy;
  numbers: ICombatNumbers;
  ledgerId: string;
  ledgerOpen: boolean;
  onToggleLedger: () => void;
}

/**
 * Os números calculados nesta ficha para o item do espaço: dano e acerto da
 * arma (com a pegada do momento), ou quanto a armadura, o escudo ou o efeito
 * soma na CA. Não renderiza nada para o que não entra em conta.
 */
const SlotCalc = ({
  slot,
  copy,
  numbers,
  ledgerId,
  ledgerOpen,
  onToggleLedger,
}: IProps) => {
  const handles = useCssHandles(SlotCalcHandles);
  const { ac } = numbers;

  const disc = (
    <button
      type="button"
      className={handles.sheetCalcDisc}
      aria-expanded={ledgerOpen}
      aria-controls={ledgerId}
      onClick={onToggleLedger}
    >
      {ledgerOpen ? 'Fechar a conta' : 'Ver a conta'}
    </button>
  );

  if (copy.snapshot.weapon) {
    const entry =
      slot === 'hand'
        ? numbers.hand
        : slot === 'offhand'
          ? numbers.offhand
          : null;
    if (!entry) return null;
    const { line } = entry;
    const damage = damageTerms(line.damage);
    const activeModeLabel = line.modes
      ? (line.modes.find((m) => m.key === line.mode)?.label ?? null)
      : null;
    const mode = activeModeLabel
      ? ` · ${activeModeLabel}`
      : line.versatile
        ? line.grip === 'two'
          ? ' · 2 mãos'
          : ' · 1 mão'
        : '';
    const category = copy.snapshot.categoryName;
    return (
      <div
        className={handles.sheetCalc}
        role="group"
        aria-label="Números nesta ficha"
      >
        <div className={handles.sheetCalcCell}>
          <span className={handles.sheetCalcCap}>Dano{mode}</span>
          <b className={handles.sheetCalcValue}>{line.damage.expression}</b>
          <CalcEquation
            lead={damage.lead}
            terms={damage.terms}
            result={line.damage.expression}
          />
        </div>
        <div className={handles.sheetCalcCell}>
          <span className={handles.sheetCalcCap}>Acerto</span>
          <b className={handles.sheetCalcValue}>{signed(line.attack.total)}</b>
          <CalcEquation
            terms={attackTerms(line.attack.parts)}
            result={signed(line.attack.total)}
          />
        </div>
        {!line.attack.proficient && (
          <p
            className={`${handles.sheetCalcNote} ${applyModifiers(handles.sheetCalcNote, 'warn')}`}
          >
            {line.attack.override === false
              ? `Sem o bônus de proficiência: a staff marcou que a ficha não é proficiente em ${category}.`
              : `Sem o bônus de proficiência: a categoria ${category} não aparece nas proficiências da ficha.`}
          </p>
        )}
      </div>
    );
  }

  if (ac.mode === 'legacy') {
    if (slot !== 'torso' && slot !== 'offhand') return null;
    if (!copy.snapshot.armor && copy.snapshot.kind !== 'shield') return null;
    return (
      <div
        className={`${handles.sheetCalc} ${applyModifiers(handles.sheetCalc, 'one')}`}
      >
        <p className={handles.sheetCalcNote}>
          A CA desta ficha ainda é a digitada ({ac.legacyValue ?? '—'}), porque{' '}
          {ac.legacyNames.join(', ')} é texto antigo. {copyTitle(copy)} entra na
          conta quando a armadura for convertida.
        </p>
      </div>
    );
  }

  const group = ac.groups.find((g) => g.slot === slot);
  if (!group) return null;
  const isArmor = group.key === 'armor';
  const context = isArmor
    ? 'Toma o lugar do 10 + DES.'
    : slot === 'offhand'
      ? 'Soma enquanto estiver na mão secundária.'
      : 'Soma por efeito do item.';
  return (
    <div
      className={`${handles.sheetCalc} ${applyModifiers(handles.sheetCalc, 'one')}`}
      role="group"
      aria-label="Quanto soma na CA"
    >
      <div className={handles.sheetCalcCell}>
        <span className={handles.sheetCalcCap}>
          {isArmor ? 'Na CA' : 'Soma na CA'}
        </span>
        <b className={handles.sheetCalcValue}>
          {isArmor ? group.subtotal : signed(group.subtotal)}
        </b>
        <CalcEquation
          terms={groupTerms(group.parts)}
          result={String(group.subtotal)}
        />
      </div>
      <p className={handles.sheetCalcNote}>
        {context}{' '}
        {ac.override ? (
          `A CA está fixada em ${ac.total} pela staff, então a peça não muda o número agora.`
        ) : (
          <>
            CA total: <b>{ac.total}</b>.
          </>
        )}{' '}
        {disc}
      </p>
    </div>
  );
};

export default SlotCalc;
