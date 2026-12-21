'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { ChevronDownIcon, ChevronUpIcon, TrashIcon } from '../../Icons';
import RaceFieldHandles from '../../RaceField/handles';
import RaceGhostAdd from '../../RaceGhostAdd';
import RaceIconButton from '../../RaceIconButton';
import PairListEditorHandles from './handles';

export interface IPair {
  label: string;
  value: string;
}

interface IProps {
  items: IPair[];
  onChange: (items: IPair[]) => void;
  /** Nome do item no singular, para os rótulos de acessibilidade ("fato"). */
  noun: string;
  addLabel: string;
  labelPlaceholder?: string;
  valuePlaceholder?: string;
  /** Permite subir e descer (a ordem é a da ficha). */
  sortable?: boolean;
}

/** Lista de pares rótulo/valor: adiciona, remove e (opcional) reordena. */
const PairListEditor = ({
  items,
  onChange,
  noun,
  addLabel,
  labelPlaceholder = 'Rótulo',
  valuePlaceholder = 'Valor',
  sortable,
}: IProps) => {
  const handles = useCssHandles(PairListEditorHandles);
  const fld = useCssHandles(RaceFieldHandles);

  const patch = (index: number, part: Partial<IPair>) =>
    onChange(items.map((it, i) => (i === index ? { ...it, ...part } : it)));

  const move = (from: number, step: -1 | 1) => {
    const to = from + step;
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    [next[from], next[to]] = [next[to], next[from]];
    onChange(next);
  };

  return (
    <div className={handles.racePairList}>
      {items.map((item, k) => (
        <div key={k} className={handles.racePairRow}>
          <input
            className={fld.raceInp}
            aria-label={`Rótulo do ${noun} ${k + 1}`}
            value={item.label}
            placeholder={labelPlaceholder}
            onChange={(e) => patch(k, { label: e.target.value })}
          />
          <input
            className={fld.raceInp}
            aria-label={`Valor do ${noun} ${k + 1}`}
            value={item.value}
            placeholder={valuePlaceholder}
            onChange={(e) => patch(k, { value: e.target.value })}
          />
          <span className={handles.racePairActs}>
            {sortable && (
              <>
                <RaceIconButton
                  small
                  off={k === 0}
                  label={`Subir ${noun} ${k + 1}`}
                  icon={<ChevronUpIcon />}
                  onClick={() => move(k, -1)}
                />
                <RaceIconButton
                  small
                  off={k === items.length - 1}
                  label={`Descer ${noun} ${k + 1}`}
                  icon={<ChevronDownIcon />}
                  onClick={() => move(k, 1)}
                />
              </>
            )}
            <RaceIconButton
              small
              danger
              label={`Remover ${noun} ${k + 1}`}
              icon={<TrashIcon />}
              onClick={() => onChange(items.filter((_, i) => i !== k))}
            />
          </span>
        </div>
      ))}
      <RaceGhostAdd
        label={addLabel}
        onClick={() => onChange([...items, { label: '', value: '' }])}
      />
    </div>
  );
};

export default PairListEditor;
