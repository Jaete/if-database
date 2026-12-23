'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { parseBonusOverride } from '@/lib/raceRules';
import type { IRaceCrossEvolution } from '@/lib/raceCrossEvolutions';
import RaceBadge from '../../../RaceBadge';
import RaceChips from '../../../RaceChips';
import RaceTable from '../../../RaceTable';
import Abilities from '../../Abilities';
import Prose from '../../Prose';
import SubracePanelHandles from '../../SubracePanel/handles';
import type { IRaceActions } from '../../types';
import CrossPanelHandles from './handles';

interface IProps {
  evolution: IRaceCrossEvolution;
  raceName: string;
  actions: IRaceActions;
}

const ABBR: Record<string, string> = {
  str: 'FOR',
  dex: 'DES',
  con: 'CON',
  int: 'INT',
  wis: 'SAB',
  cha: 'CAR',
};

/** A cross-race evolution, read only: its content is not the race's. */
const CrossPanel = ({ evolution, raceName, actions }: IProps) => {
  const handles = useCssHandles(SubracePanelHandles);
  const own = useCssHandles(CrossPanelHandles);
  const chips = Object.entries(
    parseBonusOverride(evolution.abilityBonusOverride)?.fixed ?? {}
  ).map(([key, value]) => ({
    label: `${ABBR[key]} +${value}`,
    kind: 'fixed' as const,
  }));
  const rows = [
    ...(chips.length > 0
      ? [
          {
            key: 'apt',
            cells: ['Aptidões', <RaceChips key="c" chips={chips} />],
          },
        ]
      : []),
    ...evolution.facts.map(({ label, value }) => ({
      key: label,
      cells: [label, value],
    })),
  ];

  return (
    <article className={handles.racePanel} id="race-crosspanel">
      <header
        className={`${handles.racePanelHead} ${applyModifiers(handles.racePanelHead, 'noart')}`}
      >
        <div>
          <div className={handles.racePanelKicker}>
            <span>Evolução transversal</span>
            <span>Raça original: qualquer uma</span>
          </div>
          <h3>{evolution.name}</h3>
          {evolution.epithet && (
            <p className={handles.racePanelEpithet}>{evolution.epithet}</p>
          )}
          {evolution.condition && (
            <p className={own.raceEvoCond}>
              <b>Como se chega aqui</b>
              {evolution.condition}
            </p>
          )}
        </div>
      </header>
      <div className={handles.racePanelBody}>
        <section
          className={handles.racePanelSec}
          aria-label="Características evolutivas"
        >
          <h4>
            Características evolutivas
            <span className={handles.racePanelLegend}>
              <RaceBadge kind="excl">Da evolução</RaceBadge>
            </span>
          </h4>
          <Abilities
            traits={evolution.traits}
            scope="evo"
            actions={{ ...actions, canEdit: false }}
          />
          <div className={handles.racePanelStrip}>
            <span>Continua valendo</span>
            <p>
              Todas as habilidades de {raceName} e da sub-raça escolhida. A
              evolução soma, não substitui.
            </p>
          </div>
        </section>
        {rows.length > 0 && (
          <section
            className={handles.racePanelSec}
            aria-label="Informações específicas"
          >
            <h4>Informações específicas</h4>
            <RaceTable
              label={`Informações da evolução ${evolution.name}`}
              head={['Campo', 'Valor']}
              widths={['13rem', undefined]}
              rows={rows}
            />
          </section>
        )}
        {evolution.history && (
          <section
            className={`${handles.racePanelSec} ${handles.racePanelLore}`}
            aria-label="Apresentação"
          >
            <h4>Apresentação</h4>
            <Prose text={evolution.history} />
          </section>
        )}
      </div>
    </article>
  );
};

export default CrossPanel;
