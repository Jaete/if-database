'use client';

import { useId } from 'react';
import type { IRaceTrait } from '@/db/races/race.d';
import type { TRaceDocData } from '@/lib/raceDoc/types';
import { plural } from '@/lib/plural';
import { useCssHandles } from '@/hooks/useCssHandles';
import Pill from '../Pill';
import RaceDocChoicesHandles from './handles';

interface IProps {
  data: TRaceDocData;
}

interface IEntry {
  key: string;
  name: string;
  source: string;
  trait: IRaceTrait;
}

const entriesOf = (data: TRaceDocData): IEntry[] => {
  const out: IEntry[] = [];
  const add = (source: string, traits: IRaceTrait[] = []) =>
    traits.forEach((trait) =>
      out.push({
        key: `${source}-${trait.name}`,
        name: trait.name,
        source,
        trait,
      })
    );
  add('Compartilhada', data.traits);
  add('Só da raça base', data.baseOnlyTraits);
  data.subraces.forEach((sub) => add(`Sub-raça ${sub.name}`, sub.traits));
  (data.evolutions ?? []).forEach((evo) =>
    add(`Evolução ${evo.name}`, evo.traits)
  );
  return out;
};

/**
 * Creation choices the reader found in the traits: the ones it could not
 * settle (pending, never blocking) and the ones it understood.
 */
const Choices = ({ data }: IProps) => {
  const handles = useCssHandles(RaceDocChoicesHandles);
  const titleId = useId();
  const all = entriesOf(data);
  const pending = all.filter((e) => e.trait.meta?.status === 'pending');
  const understood = all.filter(
    (e) => e.trait.meta?.status !== 'pending' && e.trait.meta?.choice
  );
  if (pending.length === 0 && understood.length === 0) return null;

  const item = (entry: IEntry, isPending: boolean) => (
    <li
      key={entry.key}
      className={`${handles.raceDocChoiceItem}${
        isPending ? ` ${handles.raceDocChoiceItem}--pending` : ''
      }`}
    >
      <b>{entry.name}</b>
      <span className={handles.raceDocChoiceSrc}>{entry.source}</span>
      <p>
        {isPending
          ? 'Regra marcada como pendente no documento. A raça é criada assim; as opções entram depois, no lápis da habilidade.'
          : `Escolha na criação: ${entry.trait.meta?.choice}.`}
      </p>
    </li>
  );

  return (
    <section className={handles.raceDocPanel} aria-labelledby={titleId}>
      <div className={handles.raceDocPanelHead}>
        <h2 id={titleId}>Escolhas de criação</h2>
        <div className={handles.raceDocPanelCount}>
          {pending.length > 0 && (
            <Pill tone="warn">
              {plural(pending.length, 'pendente', 'pendentes')}
            </Pill>
          )}
          <Pill>{plural(understood.length, 'entendida', 'entendidas')}</Pill>
        </div>
      </div>
      <div className={handles.raceDocPanelBody}>
        {pending.length > 0 && (
          <ul className={handles.raceDocChoiceList}>
            {pending.map((e) => item(e, true))}
          </ul>
        )}
        {understood.length > 0 && (
          <details className={handles.raceDocChoiceDone}>
            <summary>
              <b>
                {plural(
                  understood.length,
                  'escolha entendida',
                  'escolhas entendidas'
                )}
              </b>
            </summary>
            <ul className={handles.raceDocChoiceList}>
              {understood.map((e) => item(e, false))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
};

export default Choices;
