'use client';

import type { ISummon, IYield } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import { hiddenFormIds } from '@/lib/summon/tree';
import { TrashIcon } from '../../Icons';
import Segmented from '../../Segmented';
import CheckboxInput from '../CheckboxInput';
import { newId, put } from '../draft';
import ItemName from '../ItemName';
import TextInput from '../TextInput';
import type { IItemName } from '../useItemNames';
import YieldFieldsHandles from './handles';

interface IProps {
  kind: 'drops' | 'products';
  draft: ISummon;
  items: IItemName[];
  onChange: (next: IYield[] | undefined) => void;
}

const WORDS = {
  drops: {
    name: 'Material',
    add: 'Adicionar material',
    third: ['chance', 'Chance'],
  },
  products: {
    name: 'Recurso',
    add: 'Adicionar recurso',
    third: ['frequency', 'Frequência'],
  },
} as const;

const SCOPES = [
  { value: 'all', label: 'Todas as formas' },
  { value: 'some', label: 'Escolher' },
];

const YieldFields = ({ kind, draft, items, onChange }: IProps) => {
  const handles = useCssHandles(YieldFieldsHandles);
  const list = draft[kind] ?? [];
  const { name: nameLabel, add, third } = WORDS[kind];
  const hidden = hiddenFormIds(draft.forms);
  const set = (next: IYield[]) => onChange(next.length ? next : undefined);

  return (
    <div className={handles.smfYields} data-path={kind}>
      {list.map((record, i) => {
        const change = (next: IYield) =>
          set(list.map((y, j) => (j === i ? next : y)));
        const path = `${kind}[${i}]`;
        const chosen = record.formIds;
        return (
          <div key={record.id} className={handles.smfYield}>
            <div className={handles.smfYieldHead}>
              <ItemName
                label={nameLabel}
                path={`${path}.name`}
                name={record.name}
                itemSlug={record.itemSlug}
                items={items}
                onChange={(name, itemSlug) =>
                  change(put({ ...record, name }, 'itemSlug', itemSlug))
                }
              />
              <TextInput
                label="Quantidade"
                path={`${path}.quantity`}
                value={record.quantity}
                onChange={(text) => change(put(record, 'quantity', text))}
              />
              <button
                type="button"
                className={handles.smfYieldRemove}
                aria-label={`Remover ${record.name || 'linha'}`}
                onClick={() => set(list.filter((_, j) => j !== i))}
              >
                <TrashIcon />
              </button>
            </div>
            <div className={handles.smfYieldPair}>
              <TextInput
                label={third[1]}
                path={`${path}.${third[0]}`}
                value={record[third[0]]}
                onChange={(text) => change(put(record, third[0], text))}
              />
              <TextInput
                label="Condição"
                path={`${path}.conditions`}
                value={record.conditions}
                onChange={(text) => change(put(record, 'conditions', text))}
              />
            </div>
            {draft.forms.length > 1 && (
              <div data-path={`${path}.formIds`}>
                <div className={handles.smfYieldFor}>
                  <span>Vale para</span>
                  <Segmented
                    label={`Formas de ${record.name || 'linha'}`}
                    value={chosen ? 'some' : 'all'}
                    options={SCOPES}
                    onChange={(scope) =>
                      change(
                        put(
                          record,
                          'formIds',
                          scope === 'all'
                            ? undefined
                            : (chosen ?? draft.forms.map((f) => f.id))
                        )
                      )
                    }
                  />
                </div>
                {chosen && (
                  <div role="group" aria-label="Formas">
                    {draft.forms.map((form, n) => (
                      <CheckboxInput
                        key={form.id}
                        label={`${form.name || `Forma ${n + 1}`}${hidden.has(form.id) ? ' (oculta)' : ''}`}
                        checked={chosen.includes(form.id)}
                        onChange={(on) => {
                          const next = draft.forms
                            .map((f) => f.id)
                            .filter((id) =>
                              id === form.id ? on : chosen.includes(id)
                            );
                          // No form at all would read as every form.
                          if (next.length) {
                            change({ ...record, formIds: next });
                          }
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      <button
        type="button"
        className={handles.smfYieldAdd}
        onClick={() => set([...list, { id: newId(kind), name: '' }])}
      >
        {add}
      </button>
    </div>
  );
};

export default YieldFields;
