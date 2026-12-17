'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import AdventurePortrait from '../../AdventurePortrait';
import OutcomeListHandles from './handles';

export interface IOutcomeRow {
  id: string;
  name: string;
  image?: string;
  sub?: string;
  amount: string;
  /** Small line under the amount (e.g. "liberou o nível 6"). */
  note?: string;
  tone?: 'zero' | 'fail';
}

interface IProps {
  rows: IOutcomeRow[];
}

/** Who gets (or got) how much, one line per character. */
const OutcomeList = ({ rows }: IProps) => {
  const handles = useCssHandles(OutcomeListHandles);
  return (
    <div>
      {rows.map((row) => (
        <div
          key={row.id}
          className={`${handles.adventureFinishOutcome}${
            row.tone === 'fail'
              ? ` ${applyModifiers(handles.adventureFinishOutcome, 'fail')}`
              : ''
          }`}
        >
          <AdventurePortrait name={row.name} image={row.image} size="md" />
          <div className={handles.adventureFinishOutcomeText}>
            <span className={handles.adventureFinishOutcomeName}>
              {row.name}
            </span>
            {row.sub && (
              <span className={handles.adventureFinishOutcomeSub}>
                {row.sub}
              </span>
            )}
          </div>
          <div
            className={`${handles.adventureFinishOutcomeAmount}${
              row.tone === 'zero'
                ? ` ${applyModifiers(handles.adventureFinishOutcomeAmount, 'zero')}`
                : ''
            }`}
          >
            {row.amount}
            {row.note && <small>{row.note}</small>}
          </div>
        </div>
      ))}
    </div>
  );
};

export default OutcomeList;
