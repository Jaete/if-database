'use client';

import type { ReactNode } from 'react';
import type { IRaceProfile } from '@/db/races/race.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  overrideChips,
  speedLabels,
  toAbilityChips,
  visibleFacts,
} from '@/lib/raceView';
import RaceBadge from '../../RaceBadge';
import RaceChips from '../../RaceChips';
import RaceTable, { type IRaceTableRow } from '../../RaceTable';
import LineageTableHandles from '../LineageTable/handles';
import { lineageKey } from '../LineageTable';
import type { IRaceView } from '../types';
import CompareHandles from './handles';

type Tone = 'inh' | 'mod' | 'excl' | 'none';

interface IProps {
  race: IRaceView;
  sub: IRaceProfile & { name: string };
  /** Evolução: a aptidão não é o pacote fechado da sub-raça. */
  evolution?: boolean;
  /** Esconde as linhas herdadas ("Só o que muda"). */
  onlyChanges: boolean;
}

const LABEL: Record<Tone, string> = {
  inh: 'Herdado',
  mod: 'Modificado',
  excl: 'Exclusivo',
  none: 'Não tem',
};

const HIDDEN_FACTS = ['Altura', 'Tamanho', 'Deslocamento'] as const;

/**
 * A sub-raça (ou evolução) lida campo a campo contra a raça: herdado,
 * modificado, exclusivo ou ausente. As aptidões são um pacote fechado, sem
 * soma com a raça.
 */
const Compare = ({ race, sub, evolution, onlyChanges }: IProps) => {
  const handles = useCssHandles(CompareHandles);
  const scale = useCssHandles(LineageTableHandles);
  const rows: (IRaceTableRow & { tone: Tone })[] = [];

  const add = (
    key: string,
    label: string,
    tone: Tone,
    value: ReactNode,
    note?: string,
    base?: string
  ) =>
    rows.push({
      key,
      tone,
      cells: [
        label,
        <div key="v" className={handles.raceCmpValue}>
          {value}
          {note && <small className={handles.raceCmpNote}>{note}</small>}
          {base && base.length > 34 ? (
            <details className={handles.raceCmpMore}>
              <summary>Na raça</summary>
              <p>{base}</p>
            </details>
          ) : (
            base && (
              <small className={handles.raceCmpNote}>Na raça: {base}</small>
            )
          )}
        </div>,
        <RaceBadge
          key="s"
          kind={
            tone === 'mod'
              ? 'own'
              : tone === 'excl'
                ? 'excl'
                : tone === 'none'
                  ? 'none'
                  : 'inh'
          }
        >
          {LABEL[tone]}
        </RaceBadge>,
      ],
    });

  const simple = (
    key: 'size' | 'height' | 'maturity' | 'longevity',
    label: string
  ) => {
    const base = race[key];
    const own = sub[key];
    if (!base && !own) return;
    if (own && !base) add(key, label, 'excl', own);
    else if (own && base && own !== base)
      add(key, label, 'mod', own, undefined, base);
    else add(key, label, 'inh', own ?? base);
  };

  simple('size', 'Tamanho');
  simple('height', 'Altura');
  simple('maturity', 'Maturidade');
  simple('longevity', 'Longevidade');

  const baseSpeed = speedLabels(race.speed);
  const ownSpeed = sub.speed ? speedLabels(sub.speed) : null;
  (
    [
      ['land', 'Deslocamento terrestre', 'Não tem'],
      ['air', 'Deslocamento aéreo', 'Sem voo racial'],
      ['swim', 'Deslocamento de natação', 'Não tem'],
    ] as const
  ).forEach(([k, label, none]) => {
    const b = baseSpeed[k];
    const o = ownSpeed ? ownSpeed[k] : b;
    if (!b && !o) return;
    if (ownSpeed && b && !o) add(k, label, 'none', none);
    else if (o && !b) add(k, label, 'excl', o);
    else if (o && b && o !== b) add(k, label, 'mod', o, undefined, b);
    else add(k, label, 'inh', o);
  });

  const chips = overrideChips(sub.abilityBonusOverride);
  if (chips.length > 0 || sub.abilityScoreIncrease) {
    const closed = race.abilityBonusOverride?.trim() === 'NENHUM' && !evolution;
    add(
      'apt',
      'Aptidões raciais',
      'mod',
      chips.length > 0 ? (
        <RaceChips chips={toAbilityChips(chips)} />
      ) : (
        sub.abilityScoreIncrease
      ),
      closed
        ? 'Pacote fechado de 3 pontos. A raça principal não soma.'
        : evolution
          ? sub.abilityScoreIncrease
          : undefined
    );
  }

  if (!evolution && race.lineages && race.lineages.length > 0) {
    add(
      'lineage',
      'Linhagem dracônica',
      'inh',
      <>
        <span className={scale.raceScaleMini} aria-hidden="true">
          {race.lineages.map((l) => (
            <i key={l.name} data-lineage={lineageKey(l.name)} title={l.name} />
          ))}
        </span>
        <span>
          Escolha independente entre as {race.lineages.length} linhagens.
        </span>
        <a className={handles.raceCmpLink} href="#linhagens">
          Ver a tabela de linhagens
        </a>
      </>
    );
  }

  const baseFacts = visibleFacts(race.facts, HIDDEN_FACTS);
  const ownFacts = visibleFacts(sub.facts, HIDDEN_FACTS);
  baseFacts.forEach((f) => {
    const mine = ownFacts.find((x) => x.label === f.label);
    if (mine)
      add(`fact-${f.label}`, f.label, 'mod', mine.value, undefined, f.value);
    else add(`fact-${f.label}`, f.label, 'inh', f.value);
  });
  ownFacts
    .filter((x) => !baseFacts.some((f) => f.label === x.label))
    .forEach((f) => add(`fact-${f.label}`, f.label, 'excl', f.value));

  if (sub.availability?.sex) {
    add(
      'availability',
      'Disponibilidade',
      'excl',
      `Só personagens ${sub.availability.sex === 'M' ? 'masculinos' : 'femininos'} em criações novas.`,
      sub.availability.note
    );
  }

  const shown = onlyChanges ? rows.filter((r) => r.tone !== 'inh') : rows;
  if (shown.length === 0) {
    return (
      <p className={handles.raceCmpNote}>
        {sub.name} não muda nenhum campo da raça.
      </p>
    );
  }

  return (
    <RaceTable
      label={`Informações de ${sub.name} comparadas à raça`}
      head={['Campo', 'Valor', 'Origem']}
      widths={['11rem', undefined, '8.5rem']}
      rows={shown}
    />
  );
};

export default Compare;
