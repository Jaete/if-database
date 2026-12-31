'use client';

import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import {
  MAX_CLASS_LEVEL,
  totalsUntil,
  type IRepItem,
} from '@/lib/classView/screen';
import { labelOf } from '@/lib/classView/usage';
import type { IClassViewLevel } from '@/lib/classView/types';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IScreen } from '../useClassScreen';
import { ChevronLeftIcon, ChevronRightIcon } from '../../Icons';
import EditTools from '../EditTools';
import ScreenHandles from '../handles';
import LevelsHandles from './handles';
import '@/styles/components/classLevels.scss';

interface IProps {
  screen: IScreen;
}

const ordinal = (n: number) => `${n}º`;

/** Level by level: the table and what enters at the chosen one. */
const Levels = ({ screen }: IProps) => {
  const handles = useCssHandles(LevelsHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, items, edit, arc, level, seen } = screen;
  const rows = view.progression;
  const n = seen || level;
  const row = rows.find((r) => r.level === n);
  const archetype = view.archetypes.find((a) => a.id === arc);
  const rulerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ruler = rulerRef.current;
    const on = ruler?.querySelector<HTMLElement>('[aria-current]');
    if (!ruler || !on) return;
    ruler.scrollLeft =
      on.offsetLeft - ruler.offsetLeft - ruler.clientWidth / 2 + 22;
  }, [n]);

  // Edition 2 casters pay Mana: without slot data the column would be empty.
  const hasSlots = rows.some(
    (r) => r.magic?.spellSlots?.length || r.magic?.slotsRaw
  );
  const hasCantrips = rows.some((r) => r.magic?.cantripsKnown);
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r.columns)))];
  const edition2 = view.edition === 2;
  const hasTechniques = rows.some((r) => r.techniquePicks);
  const hasGains = rows.some(
    (r) =>
      r.gains.length ||
      r.abilityScorePoints ||
      r.abilityScoreOrTalent ||
      r.talents.general ||
      r.talents.classOnly ||
      r.summary
  );

  const arcAt = (l: number) =>
    items.filter((i) => i.scope === `a.${arc}` && i.level === l);
  const byPower = (powerId?: string) =>
    powerId ? items.find((i) => i.key === `base.${powerId}`) : undefined;

  const link = (item: IRepItem, label = item.power.name) => (
    <button
      type="button"
      className={shared.csLink}
      onClick={(event) => {
        event.stopPropagation();
        screen.openItem(item);
      }}
    >
      {label}
    </button>
  );

  const universal = (r: IClassViewLevel) => {
    const parts: string[] = [];
    if (r.abilityScorePoints) {
      parts.push(
        `+${r.abilityScorePoints} atributos${r.abilityScoreOrTalent ? ' ou 1 talento' : ''}`
      );
    } else if (r.abilityScoreOrTalent) {
      parts.push('Talento');
    }
    const extra = r.talents.general + r.talents.classOnly;
    if (extra && !r.abilityScoreOrTalent) {
      parts.push(
        `${extra} ${extra > 1 ? 'talentos' : 'talento'}${
          r.talents.classOnly ? ' de classe' : ''
        }${r.talents.orArchetype ? ' ou arquétipo' : ''}`
      );
    }
    return parts.join(', ');
  };

  const gainNames = (r: IClassViewLevel) =>
    r.gains.map((gain, i) => (
      <Fragment key={i}>
        {i > 0 && ' + '}
        {gain.options.map((o, j) => {
          const item = byPower(o.powerId);
          return (
            <Fragment key={o.label}>
              {j > 0 && ' ou '}
              {item ? link(item, o.label) : o.label}
              {o.requiresPrerequisite && (
                <abbr title="Exige um requisito, descrito na própria habilidade">
                  *
                </abbr>
              )}
            </Fragment>
          );
        })}
      </Fragment>
    ));

  const slots = (r: IClassViewLevel) => {
    const groups = (r.magic?.spellSlots ?? [])
      .map((count, i) => ({ circle: i + 1, count: Number(count) || 0 }))
      .filter((g) => g.count > 0);
    if (!groups.length) return r.magic?.slotsRaw ?? '';
    return (
      <span
        className={handles.csSlots}
        role="img"
        aria-label={`Espaços de magia: ${groups
          .map((g) => `${g.count} de ${ordinal(g.circle)}`)
          .join(', ')}`}
        title={r.magic?.slotsRaw}
      >
        {groups.map((g) => (
          <span key={g.circle} className={handles.csSlotGroup}>
            {ordinal(g.circle)}
            <span className={handles.csSlotGrid}>
              {Array.from({ length: g.count }, (_, i) => (
                <i key={i} className={handles.csSlot} />
              ))}
            </span>
          </span>
        ))}
      </span>
    );
  };

  const levelTools = (l: number) =>
    edit?.level && (
      <EditTools
        name={`nível ${l}`}
        onEdit={() => edit.level!(l)}
        onRemove={edit.removeLevel && (() => edit.removeLevel!(l))}
      />
    );

  // ── The panel of the chosen level ──
  const gains: ReactNode[] = [];
  const previous = rows.find((r) => r.level === n - 1);
  if (
    row?.proficiencyBonus !== undefined &&
    previous?.proficiencyBonus !== undefined &&
    row.proficiencyBonus > previous.proficiencyBonus
  ) {
    gains.push(
      <h4>Bônus de proficiência sobe para +{row.proficiencyBonus}</h4>
    );
  }
  if (row) {
    row.gains.forEach((gain) => {
      if (gain.options.length > 1) {
        gains.push(
          <>
            <h4>Escolha uma</h4>
            <p>
              {gain.options.map((o, j) => {
                const item = byPower(o.powerId);
                return (
                  <Fragment key={o.label}>
                    {j > 0 && ' ou '}
                    {item ? link(item, o.label) : o.label}
                  </Fragment>
                );
              })}
            </p>
          </>
        );
        return;
      }
      const [o] = gain.options;
      const item = byPower(o.powerId);
      gains.push(
        <>
          <h4>{item ? link(item, o.label) : o.label}</h4>
          {item?.lead && <p>{item.lead}</p>}
        </>
      );
    });
    if (row.summary) gains.push(<p>{row.summary}</p>);
    const at = view.archetypeLevel;
    if (n === at && !arc && view.archetypes.length) {
      gains.push(
        <>
          <h4>Escolha do arquétipo</h4>
          <button
            type="button"
            className={shared.csBtn}
            onClick={() => screen.go('arquetipos')}
          >
            Ver todos os arquétipos
          </button>
        </>
      );
    }
    if (archetype) {
      arcAt(n).forEach((item) =>
        gains.push(
          <>
            <h4>{link(item)}</h4>
            <p>
              {archetype.name}
              {labelOf(item.power).text ? `, ${labelOf(item.power).text}` : ''}
              {item.power.cost ? `, ${item.power.cost}` : ''}
            </p>
          </>
        )
      );
    } else {
      const all = items.filter(
        (i) => i.scope.startsWith('a.') && i.level === n
      );
      if (all.length) {
        gains.push(
          <details>
            <summary>O que cada arquétipo ganha aqui</summary>
            <ul className={handles.csLvNames}>
              {all.map((item) => (
                <li key={item.key}>
                  {link(item)}
                  <small>{item.from}</small>
                </li>
              ))}
            </ul>
          </details>
        );
      }
    }
    if (row.techniquePicks) {
      const reach = items.filter(
        (i) =>
          i.tab === 'tec' &&
          i.level <= n &&
          (!i.archetype || i.archetype.id === arc)
      ).length;
      gains.push(
        <>
          <h4>
            {row.techniquePicks > 1
              ? `${row.techniquePicks} técnicas à sua escolha`
              : 'Uma técnica à sua escolha'}
          </h4>
          <button
            type="button"
            className={shared.csLink}
            onClick={() =>
              screen.showRepertoire({ tab: 'tec', only: n === level })
            }
          >
            {n === level
              ? `Ver as ${reach} que você alcança`
              : 'Ver as técnicas'}
          </button>
        </>
      );
    }
    if (universal(row)) {
      gains.push(<h4>{universal(row)}</h4>);
    }
    if (row.magic?.cantripsKnown || row.magic?.spellSlots?.length) {
      gains.push(
        <>
          <h4>
            Magias neste nível
            {row.magic.cantripsKnown
              ? `: ${row.magic.cantripsKnown} truques`
              : ''}
          </h4>
          <p>{slots(row)}</p>
        </>
      );
    }
    const extras = Object.entries(row.columns);
    if (extras.length) {
      gains.push(
        <p>
          {extras.map(([label, value]) => `${label}: ${value}`).join(' · ')}
        </p>
      );
    }
    if (row.staff?.pending.length) {
      gains.push(
        <p className={shared.csPend}>
          <b>Pendente:</b> {row.staff.pending.join(' ')}
        </p>
      );
    }
  }
  if (!gains.length) {
    gains.push(<p>Nada de novo registrado neste nível.</p>);
  }

  const totals = totalsUntil(view, n);
  const owned = items.filter(
    (i) => i.scope === `a.${arc}` && i.level > 0 && i.level <= n
  );

  const ruler = Array.from({ length: MAX_CLASS_LEVEL }, (_, i) => i + 1);

  return (
    <>
      <div className={shared.csHead}>
        <div>
          <h2>Níveis</h2>
          <p>
            Cada linha mostra só o que entra naquele nível. Escolha uma para ver
            os detalhes.
          </p>
        </div>
      </div>

      <div
        ref={rulerRef}
        className={handles.csRuler}
        role="group"
        aria-label="Escolher nível"
      >
        {ruler.map((l) => (
          <button
            key={l}
            type="button"
            className={`${handles.csLvBadge}${
              l <= level ? ` ${applyModifiers(handles.csLvBadge, 'has')}` : ''
            }`}
            aria-current={l === n ? 'true' : undefined}
            onClick={() => screen.lookAt(l)}
          >
            {l}
          </button>
        ))}
      </div>

      <div className={handles.csLvGrid}>
        <div>
          <table className={handles.csLvTable}>
            <thead>
              <tr>
                <th>Nível</th>
                <th>Prof.</th>
                {hasCantrips && <th>Truques</th>}
                {hasSlots && <th>Espaços por círculo</th>}
                {columns.map((c) => (
                  <th key={c}>{c}</th>
                ))}
                {edition2 && hasTechniques && <th>Técnicas</th>}
                {edition2 && <th>Arquétipo</th>}
                {hasGains && <th>{edition2 ? 'Universal' : 'Ganhos'}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const mine = arcAt(r.level);
                return (
                  <tr
                    key={r.level}
                    className={`${handles.csLvRow}${
                      r.level === n
                        ? ` ${applyModifiers(handles.csLvRow, 'on')}`
                        : ''
                    }`}
                    onClick={() => screen.lookAt(r.level)}
                  >
                    <td>
                      <button
                        type="button"
                        className={`${handles.csLvBadge}${
                          r.level <= level
                            ? ` ${applyModifiers(handles.csLvBadge, 'has')}`
                            : ''
                        }`}
                        aria-label={`Ver o nível ${r.level}`}
                        aria-current={r.level === n ? 'true' : undefined}
                      >
                        {r.level}
                      </button>
                    </td>
                    <td data-label="Prof. ">
                      {r.proficiencyBonus !== undefined &&
                        `+${r.proficiencyBonus}`}
                    </td>
                    {hasCantrips && (
                      <td data-label="Truques ">{r.magic?.cantripsKnown}</td>
                    )}
                    {hasSlots && <td>{slots(r)}</td>}
                    {columns.map((c) => (
                      <td key={c} data-label={`${c} `}>
                        {r.columns[c]}
                      </td>
                    ))}
                    {edition2 && hasTechniques && (
                      <td data-label="Técnicas ">
                        {r.techniquePicks ? `+${r.techniquePicks}` : ''}
                      </td>
                    )}
                    {edition2 && (
                      <td>
                        {mine.length
                          ? mine.map((i) => (
                              <Fragment key={i.key}>{link(i)} </Fragment>
                            ))
                          : r.level === view.archetypeLevel
                            ? 'Escolha e habilidade'
                            : r.archetypeMilestone
                              ? 'Habilidade'
                              : ''}
                      </td>
                    )}
                    {hasGains && (
                      <td>
                        {!edition2 && gainNames(r)}
                        {!edition2 &&
                          mine.map((i) => (
                            <Fragment key={i.key}> {link(i)}</Fragment>
                          ))}
                        {!edition2 && universal(r) && r.gains.length > 0
                          ? ' · '
                          : ''}
                        {universal(r)}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {edit?.level && (
            <EditTools add="Nível" onAdd={() => edit.level!(null)} />
          )}
        </div>

        {row && (
          <div className={handles.csLvPanel} aria-live="polite">
            <header className={handles.csLvPanelHead}>
              <h3>Nível {n}</h3>
              <div className={handles.csLvArrows}>
                {levelTools(n)}
                {edit?.fields && (
                  <EditTools
                    name={`nível ${n}`}
                    onEdit={() =>
                      edit.fields!(
                        `level:${n}`,
                        [
                          'summary',
                          'proficiencyBonus',
                          'techniquePicks',
                          'abilityScorePoints',
                          'generalTalents',
                          'archetypeMilestone',
                        ],
                        `nível ${n}`
                      )
                    }
                  />
                )}
                <button
                  type="button"
                  aria-label="Nível anterior"
                  disabled={n <= 1}
                  onClick={() => screen.lookAt(n - 1)}
                >
                  <ChevronLeftIcon />
                </button>
                <button
                  type="button"
                  aria-label="Próximo nível"
                  disabled={n >= MAX_CLASS_LEVEL}
                  onClick={() => screen.lookAt(n + 1)}
                >
                  <ChevronRightIcon />
                </button>
              </div>
            </header>
            {gains.map((gain, i) => (
              <div key={i} className={handles.csLvGain}>
                {gain}
              </div>
            ))}
            <div className={handles.csLvSoFar}>
              Até aqui:{' '}
              {totals.proficiency !== undefined && (
                <>
                  proficiência <b>+{totals.proficiency}</b>
                </>
              )}
              {totals.techniques > 0 && (
                <>
                  , <b>{totals.techniques}</b> técnicas escolhidas
                </>
              )}
              {totals.talents > 0 && (
                <>
                  , <b>{totals.talents}</b>{' '}
                  {totals.talents > 1 ? 'talentos' : 'talento'}
                </>
              )}
              {owned.length > 0 && (
                <>
                  , e{' '}
                  {owned.map((i, k) => (
                    <Fragment key={i.key}>
                      {k > 0 && ', '}
                      {link(i)}
                    </Fragment>
                  ))}
                </>
              )}
              .
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default Levels;
