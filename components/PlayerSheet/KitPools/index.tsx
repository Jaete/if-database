'use client';

import type { IKitPlanPool, TRollMode } from '@/lib/levelUp';
import { hpGainOf } from '@/lib/levelUp';
import { formatModifier } from '@/lib/stats';
import { useCssHandles } from '@/hooks/useCssHandles';
import { D10Icon } from '../../Icons';
import LevelUpViewHandles from '../LevelUpView/handles';
import KitFlowHandles from './handles';

export interface IPoolView {
  id: 'hp' | 'energy';
  title: string;
  unit: string;
  pool: IKitPlanPool;
  mode: TRollMode | null;
}

interface IProps {
  level: number;
  /** CON modifier after the points of this level. */
  conMod: number;
  pools: IPoolView[];
  /** A sealed level being edited: the stored roll no longer binds. */
  editing: boolean;
  onHalf: (id: IPoolView['id']) => void;
  onRoll: (id: IPoolView['id']) => void;
  /** Takes the roll already stored. */
  onKeep: (id: IPoolView['id']) => void;
}

/** What a pool adds in this level, `null` while undecided. */
export const poolGain = (
  pool: IKitPlanPool,
  mode: TRollMode | null,
  conMod: number
) => {
  const base = mode === 'fixed' ? pool.fixed : pool.roll?.result;
  return mode && base !== undefined ? hpGainOf(base, conMod) : null;
};

const KitPools = ({
  level,
  conMod,
  pools,
  editing,
  onHalf,
  onRoll,
  onKeep,
}: IProps) => {
  const handles = useCssHandles(LevelUpViewHandles);
  const own = useCssHandles(KitFlowHandles);

  return (
    <div className={`${handles.luContent} ${handles.luContent}--single`}>
      <div className={handles.luPane}>
        <div className={handles.luPaneHead}>
          <h3>{pools.length > 1 ? 'Vida e Chi' : 'Vida'}</h3>
          <p>
            Decida antes de rolar, um de cada vez. <b>Dado rolado não volta.</b>{' '}
            Os máximos sobem; o que já foi gasto não se recupera.
          </p>
        </div>
        <div className={own.kfPools}>
          {pools.map(({ id, title, unit, pool, mode }) => {
            const rolled = !!pool.roll;
            const gain = poolGain(pool, mode, conMod);
            // A CON change counts for the levels already taken too.
            const retro = (conMod - pool.conMod) * (level - 1);
            return (
              <section key={id} className={own.kfBlock}>
                <div className={own.kfPoolHead}>
                  <h4>{title}</h4>
                  <span className={own.kfMuted}>
                    1d{pool.die} {formatModifier(conMod)} CON por nível
                  </span>
                </div>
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
                    <span data-k>Metade do dado</span>
                    <span data-v>{pool.fixed}</span>
                    <span data-sum>
                      +{hpGainOf(pool.fixed, conMod)} {unit}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    className={handles.luHpOpt}
                    aria-checked={mode === 'roll'}
                    onClick={() => (rolled ? onKeep(id) : onRoll(id))}
                  >
                    <span data-k>{rolled ? 'Rolado' : 'Rolar o dado'}</span>
                    <span className={handles.luDie}>
                      <D10Icon />
                      <b>{pool.roll?.result ?? `d${pool.die}`}</b>
                    </span>
                    <span data-sum>
                      {pool.roll
                        ? `+${hpGainOf(pool.roll.result, conMod)} ${unit}`
                        : `de +${hpGainOf(1, conMod)} a +${hpGainOf(pool.die, conMod)} ${unit}`}
                    </span>
                  </button>
                </div>
                {gain !== null && !editing && (
                  <p className={own.kfPoolSum}>
                    <span>Máximo</span> <s>{pool.max}</s>{' '}
                    <b>{pool.max + gain + retro}</b>
                    {retro !== 0 && (
                      <small>
                        inclui {formatModifier(retro)} pela CON nova nos níveis
                        anteriores
                      </small>
                    )}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default KitPools;
