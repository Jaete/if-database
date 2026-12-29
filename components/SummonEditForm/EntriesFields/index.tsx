'use client';

import type { ISummonEntry } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import AreaInput from '../AreaInput';
import TextInput from '../TextInput';
import EntriesFieldsHandles from './handles';

interface IProps {
  title: string;
  path: string;
  value: ISummonEntry[];
  onChange: (next: ISummonEntry[]) => void;
}

/** Named texts of the sheet, as the Bestiary writes traits and actions. */
const EntriesFields = ({ title, path, value, onChange }: IProps) => {
  const handles = useCssHandles(EntriesFieldsHandles);

  return (
    <div className={handles.smfEntries} data-path={path}>
      {value.map((entry, i) => {
        const change = (next: ISummonEntry) =>
          onChange(value.map((e, j) => (j === i ? next : e)));
        return (
          <div key={i} className={handles.smfEntry}>
            <TextInput
              label={`${title}: nome`}
              path={`${path}[${i}].name`}
              value={entry.name}
              onChange={(name) => change({ ...entry, name })}
            />
            <AreaInput
              label={`${title}: texto`}
              path={`${path}[${i}].description`}
              value={entry.description}
              onChange={(description) => change({ ...entry, description })}
            />
            <button
              type="button"
              className={handles.smfEntryRemove}
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            >
              Remover
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className={handles.smfEntryAdd}
        onClick={() => onChange([...value, { name: '' }])}
      >
        Adicionar em {title}
      </button>
    </div>
  );
};

export default EntriesFields;
