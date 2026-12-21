'use client';

import { useState } from 'react';
import type { IRaceLineage } from '@/db/races/race.d';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ChevronDownIcon, ChevronUpIcon, TrashIcon } from '../../Icons';
import RaceFieldHandles from '../../RaceField/handles';
import RaceGhostAdd from '../../RaceGhostAdd';
import RaceIconButton from '../../RaceIconButton';
import RaceModal from '../../RaceModal';
import PairListEditorHandles from '../PairListEditor/handles';

interface IProps {
  lineages: IRaceLineage[];
  error: string | null;
  onSave: (lineages: IRaceLineage[]) => Promise<boolean>;
  onClose: () => void;
}

/** As linhagens dracônicas: nome, afinidade elemental e coloração. */
const LineageEditor = ({ lineages, error, onSave, onClose }: IProps) => {
  const fld = useCssHandles(RaceFieldHandles);
  const pair = useCssHandles(PairListEditorHandles);
  const [items, setItems] = useState<IRaceLineage[]>(
    lineages.map((l) => ({ ...l }))
  );
  const [missing, setMissing] = useState(false);

  const patch = (index: number, part: Partial<IRaceLineage>) =>
    setItems((prev) =>
      prev.map((l, i) => (i === index ? { ...l, ...part } : l))
    );

  const move = (from: number, step: -1 | 1) => {
    const to = from + step;
    if (to < 0 || to >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  };

  const save = () => {
    const kept = items
      .map((l) => ({
        name: l.name.trim(),
        element: l.element.trim(),
        color: l.color.trim(),
      }))
      .filter((l) => l.name || l.element || l.color);
    if (kept.some((l) => !l.name)) {
      setMissing(true);
      return Promise.resolve(false);
    }
    return onSave(kept);
  };

  return (
    <RaceModal
      title="Linhagens dracônicas"
      wide
      onClose={onClose}
      error={error ?? (missing ? 'Toda linhagem precisa de um nome.' : null)}
      onSave={save}
    >
      <div className={pair.racePairList}>
        {items.map((l, k) => (
          <div
            key={k}
            className={`${pair.racePairRow} ${applyModifiers(pair.racePairRow, 'triple')}`}
          >
            <input
              className={fld.raceInp}
              aria-label={`Nome da linhagem ${k + 1}`}
              value={l.name}
              placeholder="Nome, ex.: Vermelho"
              onChange={(e) => patch(k, { name: e.target.value })}
            />
            <input
              className={fld.raceInp}
              aria-label={`Afinidade elemental da linhagem ${k + 1}`}
              value={l.element}
              placeholder="Afinidade elemental"
              onChange={(e) => patch(k, { element: e.target.value })}
            />
            <input
              className={fld.raceInp}
              aria-label={`Coloração da linhagem ${k + 1}`}
              value={l.color}
              placeholder="Coloração predominante"
              onChange={(e) => patch(k, { color: e.target.value })}
            />
            <span className={pair.racePairActs}>
              <RaceIconButton
                small
                off={k === 0}
                label={`Subir linhagem ${k + 1}`}
                icon={<ChevronUpIcon />}
                onClick={() => move(k, -1)}
              />
              <RaceIconButton
                small
                off={k === items.length - 1}
                label={`Descer linhagem ${k + 1}`}
                icon={<ChevronDownIcon />}
                onClick={() => move(k, 1)}
              />
              <RaceIconButton
                small
                danger
                label={`Remover linhagem ${k + 1}`}
                icon={<TrashIcon />}
                onClick={() =>
                  setItems((prev) => prev.filter((_, i) => i !== k))
                }
              />
            </span>
          </div>
        ))}
        <RaceGhostAdd
          label="Linhagem"
          onClick={() =>
            setItems((prev) => [...prev, { name: '', element: '', color: '' }])
          }
        />
      </div>
    </RaceModal>
  );
};

export default LineageEditor;
