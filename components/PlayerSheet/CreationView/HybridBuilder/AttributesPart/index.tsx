'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IHybridResult } from '@/lib/hybrid/rules';
import {
  hybridBonus,
  RACIAL_ATTRIBUTE_CAP,
  racialPickAllowed,
  racialPickBlocked,
  resolveBonus,
} from '@/lib/raceRules';
import type { AttributeKey } from '@/lib/stats';
import LevelUpViewHandles from '../../../LevelUpView/handles';
import {
  ATTRIBUTE_KEYS,
  attributeShort,
  originName,
  pointsText,
} from '../format';
import HybridBuilderHandles from '../handles';
import type { THybridBuilder } from '../useHybridBuilder';

interface IProps {
  builder: THybridBuilder;
  result: IHybridResult;
}

/** One row per origin and the free one, then the racial total. */
const AttributesPart = ({ builder, result }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(HybridBuilderHandles);
  const { picks, canEdit } = builder;
  const spec = hybridBonus(result);
  const totals = resolveBonus(spec, picks);
  const origins = [...result.origins].sort(
    (a, b) => Number(b.dominant) - Number(a.dominant)
  );
  const capped = ATTRIBUTE_KEYS.filter(
    (k) => totals[k] >= RACIAL_ATTRIBUTE_CAP
  );
  const missing = spec.free.filter((_, i) => !picks[i]).length;

  const row = (
    key: string,
    title: string,
    note: string,
    at: { fixed: AttributeKey } | { index: number }
  ) => (
    <div key={key} className={handles.crMixRow}>
      <div className={handles.crMixRowName}>
        <strong>{title}</strong>
        <small>{note}</small>
      </div>
      <div className={handles.crMixSix} role="radiogroup" aria-label={title}>
        {ATTRIBUTE_KEYS.map((key) => {
          const fixed = 'fixed' in at;
          const on = fixed ? at.fixed === key : picks[at.index] === key;
          const allowed = !fixed && racialPickAllowed(spec, at.index, key);
          const full =
            !fixed && !on && racialPickBlocked(spec, picks, at.index, key);
          const why = fixed
            ? 'fixo'
            : !allowed
              ? 'fora dos fixos desta sub-raça'
              : full
                ? `já está em +${RACIAL_ATTRIBUTE_CAP}`
                : '';
          return (
            <button
              key={key}
              type="button"
              role="radio"
              className={handles.crMixAttr}
              aria-checked={on}
              disabled={!canEdit || fixed || full}
              aria-label={`${attributeShort(key)}${why ? `, ${why}` : ''}`}
              title={why || undefined}
              onClick={() => !fixed && builder.setPick(at.index, key)}
            >
              {attributeShort(key)}
              <span>{on ? '+1' : full && allowed ? 'máx' : ''}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  let index = 0;
  const rows = origins.map((origin) => {
    const own = hybridBonus({ origins: [origin] });
    const fixed = ATTRIBUTE_KEYS.find((k) => own.fixed[k]);
    const title = `De ${originName(origin)}`;
    if (fixed) {
      return row(
        origin.key,
        title,
        `Único atributo fixo: ${attributeShort(fixed)}. Já aplicado.`,
        { fixed }
      );
    }
    const at = index++;
    const allowed = spec.allowed?.[at];
    const atCap = (allowed ?? [])
      .filter((k) => picks[at] !== k && capped.includes(k))
      .map((k) => ` ${attributeShort(k)} já está em +2.`)
      .join('');
    return row(
      origin.key,
      title,
      allowed
        ? `Só ${allowed.map(attributeShort).join(' ou ')}, os atributos fixos da sub-raça.${atCap}`
        : 'Sem atributo fixo: qualquer um.',
      { index: at }
    );
  });
  const free = index;

  return (
    <>
      <div className={lu.luPaneHead}>
        <h3>Atributos da raça</h3>
        <p>
          Um ponto de cada origem e um livre. No máximo +2 no mesmo atributo.
        </p>
      </div>
      <div className={handles.crMixLedger}>
        {rows}
        {row(
          'free',
          'Livre',
          capped.length > 0
            ? `Qualquer atributo. ${capped.map(attributeShort).join(' e ')} já chegou ao máximo de +2.`
            : 'Qualquer atributo, até +2.',
          { index: free }
        )}
        <div
          className={`${handles.crMixRow} ${applyModifiers(handles.crMixRow, 'total')}`}
        >
          <div className={handles.crMixRowName}>
            <strong>Total da raça</strong>
            <small>
              {missing > 0
                ? `Falta distribuir ${pointsText(missing)}.`
                : 'Os três pontos estão distribuídos.'}
            </small>
          </div>
          <div className={handles.crMixSix}>
            {ATTRIBUTE_KEYS.map((key) => (
              <div
                key={key}
                className={`${handles.crMixTotal}${
                  totals[key]
                    ? ` ${applyModifiers(handles.crMixTotal, 'has')}`
                    : ''
                }`}
              >
                {attributeShort(key)}
                <b>{totals[key] ? `+${totals[key]}` : '0'}</b>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
};

export default AttributesPart;
