'use client';

import type { IReviewTable, TReviewValue } from '@/lib/raceDoc/review';
import type { ITextDiffPart } from '@/lib/raceDoc/textDiff';
import { useCssHandles } from '@/hooks/useCssHandles';
import RaceDocReviewValueHandles from './handles';

type TSide = 'current' | 'next';

interface IProps {
  value?: TReviewValue;
  /** The value on the other side, to mark what differs. */
  other?: TReviewValue;
  side: TSide;
  /** Only `changed` items mark differences. */
  changed: boolean;
  /** Passage diff of a long text. */
  parts?: ITextDiffPart[];
  full: boolean;
  onToggleFull: () => void;
}

// Characters of unchanged text kept around a change, and the cap of a plain
// long text, while the reader has not asked for the whole thing.
const CONTEXT = 70;
const PLAIN_MAX = 420;

const isTable = (v: TReviewValue | undefined): v is IReviewTable =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Parts of one side, with long unchanged stretches cut to their edges. */
function sideParts(
  parts: ITextDiffPart[],
  side: TSide,
  full: boolean
): { parts: ITextDiffPart[]; clipped: boolean } {
  const mine = side === 'current' ? 'del' : 'add';
  const kept = parts.filter((p) => p.type === 'same' || p.type === mine);
  if (full) return { parts: kept, clipped: false };
  let clipped = false;
  const out = kept.map((p, i): ITextDiffPart => {
    if (p.type !== 'same') return p;
    const first = i === 0;
    const last = i === kept.length - 1;
    const t = p.text;
    if (first && last) return p;
    if (first && t.length > CONTEXT) {
      clipped = true;
      return { ...p, text: `… ${t.slice(-CONTEXT)}` };
    }
    if (last && t.length > CONTEXT) {
      clipped = true;
      return { ...p, text: `${t.slice(0, CONTEXT)} …` };
    }
    if (!first && !last && t.length > CONTEXT * 2 + 20) {
      clipped = true;
      return { ...p, text: `${t.slice(0, CONTEXT)} … ${t.slice(-CONTEXT)}` };
    }
    return p;
  });
  return { parts: out, clipped };
}

/** One side of an item: text (with passage marks), chips or a Campo/Valor table. */
const Value = ({
  value,
  other,
  side,
  changed,
  parts,
  full,
  onToggleFull,
}: IProps) => {
  const handles = useCssHandles(RaceDocReviewValueHandles);

  if (value === undefined) {
    return (
      <p className={handles.raceDocRvNil}>
        {side === 'current'
          ? 'Não existe na raça atual.'
          : 'Não está no documento.'}
      </p>
    );
  }

  const Mark = side === 'current' ? 'del' : 'ins';

  if (isTable(value)) {
    // Rows can repeat their first cell (e.g. several "Estado" rows), so the
    // match key is the first cell plus its occurrence number.
    const rowKeys = (rows: string[][]) => {
      const seen = new Map<string, number>();
      return rows.map((r) => {
        const n = seen.get(r[0]) ?? 0;
        seen.set(r[0], n + 1);
        return `${r[0]}#${n}`;
      });
    };
    const otherList = isTable(other) ? other.rows : [];
    const otherKeys = rowKeys(otherList);
    const otherRows = new Map(
      otherList.map((r, i) => [otherKeys[i], JSON.stringify(r)])
    );
    const keys = rowKeys(value.rows);
    return (
      <table className={handles.raceDocRvTable}>
        <thead>
          <tr>
            {value.head.map((h, hi) => (
              <th key={hi} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {value.rows.map((row, ri) => {
            const differs =
              changed && otherRows.get(keys[ri]) !== JSON.stringify(row);
            return (
              <tr key={keys[ri]}>
                {row.map((cell, i) => (
                  <td key={i}>
                    {differs ? <Mark>{cell}</Mark> : cell}
                    {differs && i === 0 && (
                      <span className={handles.raceDocSr}>
                        {side === 'current' ? ' (diferente)' : ' (novo valor)'}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  if (Array.isArray(value)) {
    const others = new Set(Array.isArray(other) ? other : []);
    return (
      <ul className={handles.raceDocRvChips}>
        {value.map((entry, i) => (
          <li key={`${entry}#${i}`}>
            {changed && !others.has(entry) ? <Mark>{entry}</Mark> : entry}
          </li>
        ))}
      </ul>
    );
  }

  if (parts && changed) {
    const shown = sideParts(parts, side, full);
    return (
      <div className={handles.raceDocRvVal}>
        <p className={handles.raceDocRvText}>
          {shown.parts.map((p, i) =>
            p.type === 'same' ? (
              <span key={i}>{p.text}</span>
            ) : (
              <Mark key={i}>{p.text}</Mark>
            )
          )}
        </p>
        {(shown.clipped || full) && (
          <button
            type="button"
            className={handles.raceDocRvFull}
            aria-pressed={full}
            onClick={onToggleFull}
          >
            {full ? 'Mostrar só os trechos' : 'Ver texto inteiro'}
          </button>
        )}
      </div>
    );
  }

  const long = value.length > PLAIN_MAX;
  const text =
    long && !full ? `${value.slice(0, PLAIN_MAX).trimEnd()}…` : value;
  return (
    <div className={handles.raceDocRvVal}>
      <p className={handles.raceDocRvText}>
        {changed ? <Mark>{text}</Mark> : text}
      </p>
      {long && (
        <button
          type="button"
          className={handles.raceDocRvFull}
          aria-pressed={full}
          onClick={onToggleFull}
        >
          {full ? 'Recolher' : 'Ver texto inteiro'}
        </button>
      )}
    </div>
  );
};

export default Value;
