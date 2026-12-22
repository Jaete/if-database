'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import AdventurePortrait from '../../AdventurePortrait';
import OutcomeTableHandles from './handles';

export interface IOutcomeLine {
  text: string;
  /** ok: delivered; bad: failed; note: small caption; zero: nothing. */
  tone?: 'ok' | 'bad' | 'note' | 'zero';
}

export interface IOutcomeRow {
  id: string;
  name: string;
  image?: string;
  sub?: string;
  xp: IOutcomeLine[];
  loot: IOutcomeLine[];
  /** Third column (the confirmation shows the gil apart from the items). */
  gil?: IOutcomeLine[];
}

interface IProps {
  rows: IOutcomeRow[];
  labels: { xp: string; loot: string; gil?: string };
}

/** Who gets (or got) what, one line per character: XP, items and gil. */
const OutcomeTable = ({ rows, labels }: IProps) => {
  const handles = useCssHandles(OutcomeTableHandles);
  const withGil = labels.gil !== undefined;
  const mod = withGil
    ? ` ${applyModifiers(handles.adventureFinishOutcome, 'gil')}`
    : '';
  const cell = (lines: IOutcomeLine[]) => (
    <span className={handles.adventureFinishOutcomeCell}>
      {lines.map((l, i) => (
        <span
          key={i}
          className={`${handles.adventureFinishOutcomeLine}${
            l.tone
              ? ` ${applyModifiers(handles.adventureFinishOutcomeLine, l.tone)}`
              : ''
          }`}
        >
          {l.text}
        </span>
      ))}
    </span>
  );
  return (
    <div role="table" aria-label="Quem recebe o quê">
      <div
        role="row"
        className={`${handles.adventureFinishOutcome} ${handles.adventureFinishOutcomeHead}${mod}`}
      >
        <span aria-hidden="true" />
        <span role="columnheader">Personagem</span>
        <span role="columnheader">{labels.xp}</span>
        <span role="columnheader">{labels.loot}</span>
        {withGil && <span role="columnheader">{labels.gil}</span>}
      </div>
      {rows.map((row) => (
        <div
          key={row.id}
          role="row"
          className={`${handles.adventureFinishOutcome}${mod}`}
        >
          <AdventurePortrait name={row.name} image={row.image} size="md" />
          <span role="cell" className={handles.adventureFinishOutcomeText}>
            <span className={handles.adventureFinishOutcomeName}>
              {row.name}
            </span>
            {row.sub && (
              <span className={handles.adventureFinishOutcomeSub}>
                {row.sub}
              </span>
            )}
          </span>
          <span role="cell">{cell(row.xp)}</span>
          <span role="cell">{cell(row.loot)}</span>
          {withGil && row.gil && <span role="cell">{cell(row.gil)}</span>}
        </div>
      ))}
    </div>
  );
};

export default OutcomeTable;
