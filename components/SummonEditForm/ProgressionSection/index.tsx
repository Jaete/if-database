'use client';

import type { ISummonLevel } from '@/db/summons/summon';
import type { ILevelPerk } from '@/db/monsters/monster';
import { useCssHandles } from '@/hooks/useCssHandles';
import { put } from '../draft';
import NumberInput from '../NumberInput';
import SelectInput from '../SelectInput';
import TextInput from '../TextInput';
import PerkFields from './PerkFields';
import ProgressionSectionHandles from './handles';

interface IProps {
  levels: ISummonLevel[];
  onChange: (next: ISummonLevel[]) => void;
}

const ProgressionSection = ({ levels, onChange }: IProps) => {
  const handles = useCssHandles(ProgressionSectionHandles);
  const last = levels[levels.length - 1]?.level ?? 0;

  return (
    <div className={handles.smfProgression} data-path="levels">
      {levels.map((mark, i) => {
        const path = `levels[${i}]`;
        const set = (next: ISummonLevel) =>
          onChange(levels.map((l, j) => (j === i ? next : l)));
        const perks = mark.acquiredPerks ?? [];
        const setPerks = (acquiredPerks: ILevelPerk[]) =>
          set({ ...mark, acquiredPerks });
        return (
          <div key={i} className={handles.smfMark} data-path={path}>
            <div className={handles.smfPair}>
              <NumberInput
                label="Nível do marco"
                path={`${path}.level`}
                value={mark.level}
                onChange={(level) => set({ ...mark, level: level as number })}
              />
              <SelectInput
                label="Estado"
                path={`${path}.pending`}
                value={mark.pending ? 'open' : 'done'}
                options={[
                  ['done', 'Definido'],
                  ['open', 'A definir'],
                ]}
                onChange={(next) =>
                  set(put(mark, 'pending', next === 'open' || undefined))
                }
              />
            </div>
            <TextInput
              label="Marco"
              path={`${path}.title`}
              value={mark.title}
              onChange={(title) => set(put(mark, 'title', title))}
            />
            {perks.map((perk, k) => (
              <PerkFields
                key={k}
                perk={perk}
                path={`${path}.acquiredPerks[${k}]`}
                onChange={(next) =>
                  setPerks(perks.map((p, j) => (j === k ? next : p)))
                }
                onRemove={() => setPerks(perks.filter((_, j) => j !== k))}
              />
            ))}
            <button
              type="button"
              className={handles.smfFormsAdd}
              onClick={() => setPerks([...perks, { type: 'habilidade' }])}
            >
              Adicionar ganho
            </button>
            <button
              type="button"
              className={handles.smfFormsRemove}
              onClick={() => onChange(levels.filter((_, j) => j !== i))}
            >
              Remover marco
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className={handles.smfFormsAdd}
        disabled={levels.length >= 20}
        onClick={() =>
          onChange([
            ...levels,
            { level: Math.min(20, last + 1), acquiredPerks: [] },
          ])
        }
      >
        Adicionar marco
      </button>
    </div>
  );
};

export default ProgressionSection;
