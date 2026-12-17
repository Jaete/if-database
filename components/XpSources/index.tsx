'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  XP_PRESETS,
  creatureXp,
  formatXp,
  raidXp,
  tournamentXp,
} from '@/lib/xp';
import { PlusIcon } from '../Icons';
import LevelUpButton from '../LevelUpButton';
import XpSourcesHandles from './handles';
import '@/styles/components/xpReceipt.scss';

export interface IXpTarget {
  id: string;
  name: string;
  /** Sealed level: creature XP is computed against it. */
  level: number;
  /** XP pool counted from the start of the sealed level. */
  xp: number;
}

export interface IXpSourceLine {
  line: string;
  /** Value for a single target (for a creature line: already times `qty`). */
  value: number;
  /** Present on creature lines, so a group can recompute it per target. */
  creature?: { lvl: number; qty: number };
}

interface IProps {
  targets: IXpTarget[];
  categories: readonly (readonly [string, string])[];
  initialCategory: string;
  /** Tournament calculator inside "Eventos" (the sheet has it, the group not). */
  withTournament?: boolean;
  /** Initial value of the raid "Participantes" stepper. */
  raidParticipants?: number;
  onAdd: (line: IXpSourceLine) => void;
  onSound?: (sound: 'coinsUi' | 'pageTurn') => void;
}

/**
 * The XP sources of the receipt: category tabs, quick presets from the forum
 * tables and the creature / raid / tournament calculators. Shared by the
 * sheet's "Conceder XP" (one target) and the adventure finish (a group).
 * Renders a fragment: the parent owns the surrounding grid.
 */
const XpSources = ({
  targets,
  categories,
  initialCategory,
  withTournament = false,
  raidParticipants = 4,
  onAdd,
  onSound,
}: IProps) => {
  const handles = useCssHandles(XpSourcesHandles);
  const single = targets.length === 1 ? targets[0] : null;
  const [cat, setCat] = useState(initialCategory);
  const [cre, setCre] = useState(() => ({
    lvl: Math.max(
      1,
      Math.round(
        targets.reduce((sum, t) => sum + t.level, 0) /
          Math.max(1, targets.length)
      )
    ),
    qty: 1,
  }));
  const [raid, setRaid] = useState({ n: raidParticipants, days: 0 });
  const [tour, setTour] = useState({ r: 1, win: false });

  const add = (line: IXpSourceLine) => {
    onAdd(line);
    onSound?.('coinsUi');
  };

  const stepper = (
    value: number,
    min: number,
    max: number,
    set: (n: number) => void,
    label: string
  ) => (
    <span className={handles.luGrantStep}>
      <button
        type="button"
        disabled={value <= min}
        aria-label={`Diminuir ${label}`}
        onClick={() => set(value - 1)}
      >
        −
      </button>
      <output>{value}</output>
      <button
        type="button"
        disabled={value >= max}
        aria-label={`Aumentar ${label}`}
        onClick={() => set(value + 1)}
      >
        +
      </button>
    </span>
  );

  const pane = (): ReactNode => {
    const presets = XP_PRESETS[cat];
    if (presets) {
      return (
        <>
          <div className={handles.luGrantGrid}>
            {presets.map((p, i) => (
              <button
                key={i}
                type="button"
                className={`${handles.luGrantSrc}${p.big ? ` ${handles.luGrantSrc}--rank` : ''}`}
                onClick={() => add({ line: p.line, value: p.value })}
              >
                <span>{p.kind}</span>
                <b>{p.big ?? p.name}</b>
                <em>+{formatXp(p.value)}</em>
                <i aria-hidden="true">+</i>
              </button>
            ))}
          </div>
          {cat === 'exploracao' && (
            <p className={handles.luGrantFormula}>
              Ruínas somam as criaturas à parte: use a aba Criaturas.
            </p>
          )}
          {cat === 'eventos' && withTournament && (
            <div className={handles.luGrantCalc}>
              <h3>Torneio</h3>
              <div className={handles.luGrantRow}>
                <label className={handles.xpSourcesLabel}>
                  <span>Rodadas vencidas</span>
                  {stepper(
                    tour.r,
                    0,
                    30,
                    (r) => setTour({ ...tour, r }),
                    'rodadas'
                  )}
                </label>
                <label className={handles.luGrantCheck}>
                  <input
                    type="checkbox"
                    checked={tour.win}
                    onChange={(e) =>
                      setTour({ ...tour, win: e.target.checked })
                    }
                  />
                  Campeão (+1.000)
                </label>
              </div>
              <div className={handles.luGrantFormula}>
                250 × {tour.r}
                {tour.win ? ' + 1.000' : ''} ={' '}
                <b>{formatXp(tournamentXp(tour.r, tour.win))}</b>
              </div>
              <div>
                <LevelUpButton
                  disabled={tournamentXp(tour.r, tour.win) === 0}
                  onClick={() =>
                    add({
                      line: `Torneio: ${tour.r} rodadas${tour.win ? ', campeão' : ''}`,
                      value: tournamentXp(tour.r, tour.win),
                    })
                  }
                >
                  <PlusIcon width={14} height={14} />
                  Somar {formatXp(tournamentXp(tour.r, tour.win))} XP
                </LevelUpButton>
              </div>
            </div>
          )}
        </>
      );
    }
    if (cat === 'criaturas') {
      const eachFor = (t: IXpTarget) => creatureXp(cre.lvl, t.level);
      const label = `${cre.qty > 1 ? `${cre.qty} criaturas` : 'Criatura'} nv ${cre.lvl}`;
      // The value stored on the line is only used by a single target; a group
      // recomputes it per character from `creature`.
      const addCreature = () =>
        add({
          line: label,
          value: single ? eachFor(single) * cre.qty : 0,
          creature: { lvl: cre.lvl, qty: cre.qty },
        });
      return (
        <div className={handles.luGrantCalc}>
          <h3>Calculadora de criaturas</h3>
          <div className={handles.luGrantRow}>
            <label className={handles.xpSourcesLabel}>
              <span>Nível da criatura</span>
              {stepper(
                cre.lvl,
                1,
                30,
                (lvl) => setCre({ ...cre, lvl }),
                'nível da criatura'
              )}
            </label>
            <label className={handles.xpSourcesLabel}>
              <span>Quantidade</span>
              {stepper(
                cre.qty,
                1,
                20,
                (qty) => setCre({ ...cre, qty }),
                'quantidade'
              )}
            </label>
          </div>
          {single ? (
            <div className={handles.luGrantFormula}>
              200 {cre.lvl - single.level >= 0 ? '+' : '−'} 50 ×{' '}
              {Math.abs(cre.lvl - single.level)} (nível {cre.lvl} contra{' '}
              {single.name} {single.level}) = <b>{formatXp(eachFor(single))}</b>
              {eachFor(single) === 20 ? ' (mínimo)' : ''} × {cre.qty} ={' '}
              <b>{formatXp(eachFor(single) * cre.qty)}</b>
            </div>
          ) : (
            <div className={handles.luGrantFormula}>
              200 ± 50 por nível de diferença, contra o nível de <b>cada</b>{' '}
              personagem:{' '}
              {targets.map((t, i) => (
                <span key={t.id}>
                  {i > 0 ? ' · ' : ''}
                  {t.name.split(' ')[0]} {t.level} ={' '}
                  <b>{formatXp(eachFor(t) * cre.qty)}</b>
                </span>
              ))}
            </div>
          )}
          <div>
            <LevelUpButton onClick={addCreature}>
              <PlusIcon width={14} height={14} />
              {single
                ? `Somar ${formatXp(eachFor(single) * cre.qty)} XP`
                : `Somar ${label.toLowerCase()}`}
            </LevelUpButton>
          </div>
        </div>
      );
    }
    if (cat === 'raide') {
      const value = raidXp(raid.n, raid.days);
      return (
        <div className={handles.luGrantCalc}>
          <h3>Raide</h3>
          <div className={handles.luGrantRow}>
            <label className={handles.xpSourcesLabel}>
              <span>Participantes</span>
              {stepper(
                raid.n,
                1,
                30,
                (n) => setRaid({ ...raid, n }),
                'participantes'
              )}
            </label>
            <label className={handles.xpSourcesLabel}>
              <span>Dias no jogo</span>
              {stepper(
                raid.days,
                0,
                30,
                (days) => setRaid({ ...raid, days }),
                'dias'
              )}
            </label>
          </div>
          <div className={handles.luGrantFormula}>
            5.000 ÷ {raid.n} + 500 × {raid.days} = <b>{formatXp(value)}</b>
          </div>
          <div>
            <LevelUpButton
              onClick={() =>
                add({
                  line: `Raide (${raid.n} participantes, ${raid.days} ${raid.days === 1 ? 'dia' : 'dias'})`,
                  value,
                })
              }
            >
              <PlusIcon width={14} height={14} />
              Somar {formatXp(value)} XP
            </LevelUpButton>
          </div>
        </div>
      );
    }
    // Correção: estornar uma concessão ou lançar valor livre negativo.
    if (cat === 'correcao') {
      return (
        <div className={handles.luGrantCalc}>
          <h3>Correção</h3>
          <p className={handles.luGrantFormula}>
            Corrige sem apagar o histórico. Use o valor livre com sinal
            negativo, por exemplo <b>−250</b>, ou estorne uma concessão no
            diário. <b>O nível nunca cai:</b> se a XP passar de zero para baixo,
            a barra fica negativa até as próximas concessões compensarem.
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <>
      <div className={handles.luGrantCats} role="tablist" aria-label="Fontes">
        {categories.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={cat === key}
            onClick={() => {
              setCat(key);
              onSound?.('pageTurn');
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {pane()}
    </>
  );
};

export default XpSources;
