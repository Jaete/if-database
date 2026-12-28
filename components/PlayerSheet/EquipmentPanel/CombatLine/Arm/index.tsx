'use client';

import { useId } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ABILITY_LABELS } from '@/lib/itemFormat';
import { signed, type IDamageExtra, type IWeaponLine } from '@/lib/combatMath';
import { copyTitle } from '@/lib/sheetItems';
import type { ICombatNumbers, IHandLine } from '../../../useCombatNumbers';
import { onRadioGroupKeyDown } from '../../../radioGroup';
import CalcEquation, { attackTerms, damageTerms } from '../../../CalcEquation';
import CopyMarks from '../../../CopyMarks';
import ItemTier from '../../../../ItemTier';
import ProfMark from './ProfMark';
import ArmHandles from './handles';

interface IProps {
  /** A mão da arma; `null` no ataque desarmado. */
  slot: 'hand' | 'offhand' | null;
  entry: IHandLine | null;
  line: IWeaponLine;
  numbers: ICombatNumbers;
  editable: boolean;
}

const SLOT_CAPS = {
  hand: 'Mão principal',
  offhand: 'Mão secundária',
} as const;

const extraText = (extra: IDamageExtra) =>
  `+${extra.dice}${extra.elementLabel ? ` ${extra.elementLabel}` : ''}`;

/**
 * Uma mão da linha de combate: nome da arma, dano e acerto com a conta, os
 * extras, o crítico, o alcance e, na arma Versátil, o alternador 1 mão / 2
 * mãos (só de visualização). Também mostra o soco (sem arma nas mãos, ou
 * sempre para quem tem artes marciais).
 */
const Arm = ({ slot, entry, line, numbers, editable }: IProps) => {
  const handles = useCssHandles(ArmHandles);
  const whyId = useId();
  const snapshot = entry?.copy.snapshot ?? null;
  const refine = entry?.copy.refine ?? 0;
  const damage = damageTerms(line.damage);
  const hit = attackTerms(line.attack.parts);

  const named = (snapshot?.namedEffects ?? []).filter(
    (n) => !(n.mechanics ?? []).some((e) => e.type === 'damage')
  );

  const candidates =
    line.ability?.candidates ?? snapshot?.weapon?.damage.abilities ?? [];
  const other = line.ability
    ? candidates.find((k) => k !== line.ability?.key)
    : undefined;
  const why =
    line.ability && line.ability.reason !== 'fixed' && other ? (
      <span>
        {line.ability.reason === 'finesse'
          ? 'Acuidade'
          : `Maior entre ${candidates.map((k) => ABILITY_LABELS[k] ?? k).join(' e ')}`}
        :{' '}
        <b>
          {line.ability.label} {signed(line.ability.mod)}
        </b>{' '}
        ({ABILITY_LABELS[other] ?? other} {signed(numbers.mods[other] ?? 0)})
      </span>
    ) : null;

  const versatile = slot === 'hand' ? line.versatile : null;
  const twoBlocked = !numbers.offhandEmpty;

  const ranged =
    !!line.range && !!line.rangeBase && line.range !== line.rangeBase;
  const reload = snapshot?.weapon?.reload;
  const category = snapshot?.categoryKey;

  const hasMeta =
    !!versatile ||
    !!line.modes ||
    !!why ||
    !!line.replacedDice ||
    !!line.range ||
    !!reload ||
    (!!snapshot && line.ability === null) ||
    (!slot && !!numbers.handLegacyName);

  return (
    <article
      className={handles.sheetArm}
      aria-label={slot ? SLOT_CAPS[slot] : 'Ataque desarmado'}
    >
      <div className={handles.sheetArmHead}>
        <span className={handles.sheetArmCap}>
          {slot ? SLOT_CAPS[slot] : 'Desarmado'}
        </span>
        <span className={handles.sheetArmName}>
          {entry ? copyTitle(entry.copy) : 'Soco'}
        </span>
        {entry?.copy.customName && snapshot && (
          <span className={handles.sheetArmAlias}>{snapshot.name}</span>
        )}
        {snapshot && (
          <span className={handles.sheetArmChips}>
            <ItemTier tier={snapshot.tier} />
            <CopyMarks refine={refine} />
          </span>
        )}
      </div>

      <div className={handles.sheetArmNums}>
        <div className={handles.sheetArmNum}>
          <span className={handles.sheetArmNumCap}>Dano</span>
          <b className={handles.sheetArmNumValue}>{line.damage.expression}</b>
          <CalcEquation
            lead={damage.lead}
            terms={damage.terms}
            result={line.damage.expression}
          />
        </div>
        <div className={handles.sheetArmNum}>
          <span className={handles.sheetArmNumCap}>
            Acerto
            {snapshot && category && (
              <ProfMark
                weaponName={snapshot.name}
                categoryName={snapshot.categoryName}
                weaponText={numbers.weaponText.join(', ')}
                proficiencyBonus={numbers.proficiencyBonus}
                recognized={line.attack.recognized}
                decision={line.attack.override}
                isStaff={numbers.isStaff}
                editable={editable}
                onDecide={(decision) =>
                  numbers.setWeaponOverride(category, decision)
                }
              />
            )}
          </span>
          <b className={handles.sheetArmNumValue}>
            {signed(line.attack.total)}
          </b>
          <CalcEquation terms={hit} result={signed(line.attack.total)} />
        </div>
      </div>

      <ul className={handles.sheetArmXtras} aria-label="Extras">
        {line.extras.map((extra, i) => (
          <li key={`x${i}`} className={handles.sheetArmXtra}>
            {extraText(extra)}
          </li>
        ))}
        {line.critExtras.map((extra, i) => (
          <li key={`c${i}`} className={handles.sheetArmXtra}>
            <small>crítico</small>
            {extraText(extra)}
          </li>
        ))}
        <li className={handles.sheetArmXtra}>
          <small>crítico</small>×{line.critMultiplier}
        </li>
        {named.map((n) => (
          <li
            key={n.key}
            className={`${handles.sheetArmXtra} ${applyModifiers(handles.sheetArmXtra, 'text')}`}
            title="Efeito condicional: o texto está no leitor do espaço"
          >
            {n.name}
          </li>
        ))}
      </ul>

      {hasMeta && (
        <div className={handles.sheetArmMeta}>
          {line.modes && slot && (
            <span className={handles.sheetVers}>
              <span
                className={handles.sheetVersRail}
                role="radiogroup"
                aria-label={`Modo de ${entry ? copyTitle(entry.copy) : 'arma'}`}
                onKeyDown={onRadioGroupKeyDown}
              >
                {line.modes.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    className={handles.sheetVersOpt}
                    role="radio"
                    aria-checked={line.mode === m.key}
                    tabIndex={line.mode === m.key ? 0 : -1}
                    onClick={() =>
                      numbers.setMode(slot as 'hand' | 'offhand', m.key)
                    }
                  >
                    {m.label} <span>{m.line.expression}</span>
                  </button>
                ))}
              </span>
              <span className={handles.sheetVersWhy} id={whyId}>
                {line.modesKind === 'sequence'
                  ? 'Especial · ida e volta, um acerto para cada'
                  : snapshot?.properties.some((p) => /^h[ií]brida/i.test(p))
                    ? 'Híbrida · lâmina ou tiro, sem somar'
                    : 'Especial · ricocheteia: alvo 1, alvo 2 e volta à mão'}
              </span>
            </span>
          )}
          {line.modes && line.mode === 'shot' && snapshot && (
            <>
              {snapshot.properties
                .filter((p) =>
                  /^munic[aã]o|^recarg|^capaci/i.test(
                    p.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                  )
                )
                .map((p, i) => (
                  <span key={`sp${i}`}>{p}</span>
                ))}
            </>
          )}
          {versatile && (
            <span className={handles.sheetVers}>
              <span
                className={handles.sheetVersRail}
                role="radiogroup"
                aria-label={`Pegada de ${entry ? copyTitle(entry.copy) : 'arma'}`}
                onKeyDown={onRadioGroupKeyDown}
              >
                <button
                  type="button"
                  className={handles.sheetVersOpt}
                  role="radio"
                  aria-checked={line.grip === 'one'}
                  tabIndex={line.grip === 'one' ? 0 : -1}
                  onClick={() => numbers.setTwoHands(false)}
                >
                  1 mão <span>{versatile.oneHand.expression}</span>
                </button>
                <button
                  type="button"
                  className={handles.sheetVersOpt}
                  role="radio"
                  aria-checked={line.grip === 'two'}
                  aria-disabled={twoBlocked || undefined}
                  aria-describedby={twoBlocked ? whyId : undefined}
                  tabIndex={line.grip === 'two' ? 0 : -1}
                  onClick={() => {
                    if (!twoBlocked) numbers.setTwoHands(true);
                  }}
                >
                  2 mãos <span>{versatile.twoHand.expression}</span>
                </button>
              </span>
              <span className={handles.sheetVersWhy} id={whyId}>
                {twoBlocked
                  ? `a mão secundária está com ${numbers.offhandName ?? 'outro item'}`
                  : 'Versátil · troca sem custo'}
              </span>
            </span>
          )}
          {why}
          {line.replacedDice && (
            <span>
              Dado desarmado da classe no lugar do da arma ({line.replacedDice})
            </span>
          )}
          {line.range && (
            <span className={handles.sheetArmRange}>
              {line.range}
              {ranged && (
                <small>
                  {' '}
                  · {line.rangeBase} na loja, +{refine}m do refino na máxima
                </small>
              )}
            </span>
          )}
          {reload && <span>Recarga {reload}</span>}
          {!slot && numbers.handLegacyName && (
            <span>
              A mão principal ainda é texto da ficha antiga (
              <b>{numbers.handLegacyName}</b>) e não entra na conta.
            </span>
          )}
          {snapshot && line.ability === null && (
            <span>Sem atributo no dano; o acerto usa DES</span>
          )}
        </div>
      )}
    </article>
  );
};

export default Arm;
