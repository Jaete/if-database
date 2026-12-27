'use client';

import type { IKitPlanPool, TRollMode } from '@/lib/levelUp';
import { hpGainOf } from '@/lib/levelUp';
import { convertedGain, energyGain } from '@/lib/classRules/hp';
import { formatModifier } from '@/lib/stats';
import { useCssHandles } from '@/hooks/useCssHandles';
import { D10Icon } from '../../Icons';
import LevelUpViewHandles from '../LevelUpView/handles';
import KitFlowHandles from './handles';

export interface IPoolView {
  id: 'hp' | 'energy' | 'mana';
  title: string;
  unit: string;
  pool: IKitPlanPool;
  mode: TRollMode | null;
  /** Abbreviation of the attribute that feeds the pool. */
  attr: string;
  /** Its modifier after the points of this level. */
  mod: number;
  /** What a modifier raised in this level adds to the ones before it. */
  retro: number;
  /** First level `retro` counts. */
  since: number;
  /** Levels before an attribute swap, which follow the class's attribute. */
  earlier?: { attr: string; mod: number; retro: number; until: number };
  /** The level takes the whole die: nothing to choose. */
  first?: boolean;
  /** Archetype that moved the die of a stored roll. */
  source?: string;
}

interface IProps {
  level: number;
  pools: IPoolView[];
  /** A sealed level being edited: the stored roll no longer binds. */
  editing: boolean;
  onHalf: (id: IPoolView['id']) => void;
  onRoll: (id: IPoolView['id']) => void;
  /** Takes the roll already stored. */
  onKeep: (id: IPoolView['id']) => void;
}

/** A stored roll, moved to the die in force where the pool converts it. */
const rollGain = (pool: IKitPlanPool, mod: number) => {
  const gain = hpGainOf(pool.roll!.result, mod);
  if (pool.swap) {
    return energyGain(pool.roll!.result, pool.roll!.die, pool.die, mod);
  }
  return pool.converts
    ? convertedGain(gain, pool.roll!.die, pool.die, mod)
    : gain;
};

/** What a pool adds in this level, `null` while undecided. */
export const poolGain = ({ pool, mode, mod, first }: IPoolView) => {
  if (first) return hpGainOf(pool.die, mod);
  if (mode === 'fixed') return hpGainOf(pool.fixed, mod);
  return mode && pool.roll ? rollGain(pool, mod) : null;
};

/** "Vida", "Vida e Chi", "Vida, Chi e Mana". */
export const poolNames = (pools: IPoolView[]) =>
  pools
    .map((p) => p.title)
    .join(', ')
    .replace(/, ([^,]*)$/, ' e $1');

const KitPools = ({
  level,
  pools,
  editing,
  onHalf,
  onRoll,
  onKeep,
}: IProps) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const own = useCssHandles(KitFlowHandles);

  const row = (view: IPoolView) => {
    const { id, title, unit, pool, mode, attr, mod, retro, since, first } =
      view;
    const rolled = !!pool.roll;
    const gain = poolGain(view);
    const moved =
      !first && pool.converts && !!pool.roll && pool.roll.die !== pool.die;
    // What it already held plus everything this level brings.
    const { earlier } = view;
    const max =
      pool.max +
      (gain ?? 0) +
      retro +
      (earlier?.retro ?? 0) +
      (pool.retro ?? 0);

    return (
      <section key={id} className={own.kfPool}>
        <div>
          <h4>{title}</h4>
          <span className={own.kfPoolDie}>
            1d{pool.die} {formatModifier(mod)} {attr} por nível
          </span>
        </div>
        {first ? (
          <div className={own.kfPoolFirst}>
            <b>
              +{gain} {unit}, sem rolar
            </b>
            <span>
              O primeiro nível de {title} dá {pool.die},{' '}
              {mod < 0 ? `menos ${-mod}` : `mais ${mod}`} de {attr}. Do próximo
              em diante você escolhe entre rolar e metade.
            </span>
          </div>
        ) : (
          <div
            className={handles.luHpStage}
            role="radiogroup"
            aria-label={`Como ganhar ${title}`}
          >
            <button
              type="button"
              role="radio"
              className={handles.luHpOpt}
              aria-checked={mode === 'fixed'}
              disabled={rolled && !editing}
              onClick={() => onHalf(id)}
            >
              <span data-v>{pool.fixed}</span>
              <span data-k>Metade</span>
              <span data-sum>
                +{hpGainOf(pool.fixed, mod)} {unit}
              </span>
            </button>
            <button
              type="button"
              role="radio"
              className={handles.luHpOpt}
              aria-checked={mode === 'roll'}
              onClick={() => (rolled ? onKeep(id) : onRoll(id))}
            >
              <span className={handles.luDie}>
                <D10Icon />
                <b>{pool.roll?.result ?? `d${pool.die}`}</b>
              </span>
              <span data-k>{rolled ? 'Rolado' : 'Rolar'}</span>
              <span data-sum>
                {pool.roll
                  ? `+${rollGain(pool, mod)} ${unit}`
                  : `+${hpGainOf(1, mod)} a +${hpGainOf(pool.die, mod)} ${unit}`}
              </span>
            </button>
          </div>
        )}
        {!editing && (
          <div className={own.kfPoolMax} data-off={gain === null || undefined}>
            {gain === null || !pool.max ? 'Máximo' : `Máximo, era ${pool.max}`}
            <b>{gain === null ? pool.max : max}</b>
          </div>
        )}
        {moved && (
          <p className={own.kfPoolWhy}>
            {pool.roll!.result} rolado no d{pool.roll!.die},{' '}
            <b>
              {formatModifier(
                rollGain(pool, mod) - hpGainOf(pool.roll!.result, mod)
              )}
            </b>{' '}
            pela troca para o d{pool.die}
            {view.source ? ` do ${view.source}` : ''} e {formatModifier(mod)} de{' '}
            {attr}. A rolagem não se repete.
          </p>
        )}
        {retro !== 0 && !editing && (
          <p className={own.kfPoolWhy}>
            A {attr} subiu para {formatModifier(mod)}:{' '}
            <b>
              {formatModifier(retro)} {unit}
            </b>{' '}
            pelos níveis {since} a {level - 1}, já somados ao máximo.
          </p>
        )}
        {!!earlier?.retro && !editing && (
          <p className={own.kfPoolWhy}>
            A {earlier.attr} subiu para {formatModifier(earlier.mod)}:{' '}
            <b>
              {formatModifier(earlier.retro)} {unit}
            </b>{' '}
            pelos níveis 1 a {earlier.until}, já somados ao máximo.
          </p>
        )}
        {!!pool.retro && !editing && (
          <p className={own.kfPoolWhy}>
            O arquétipo dá{' '}
            <b>
              {formatModifier(pool.retro)} {unit}
            </b>{' '}
            pelos níveis já concluídos, somados ao máximo.
          </p>
        )}
      </section>
    );
  };

  return (
    <div className={`${handles.luContent} ${handles.luContent}--single`}>
      <div className={handles.luPane}>
        <div className={handles.luPaneHead}>
          <h3>{poolNames(pools)}</h3>
          <p>
            Decida antes de rolar, um de cada vez. <b>Dado rolado não volta.</b>{' '}
            Os máximos sobem; o que já foi gasto não se recupera.
          </p>
        </div>
        <div className={own.kfPools}>{pools.map(row)}</div>
      </div>
    </div>
  );
};

export default KitPools;
