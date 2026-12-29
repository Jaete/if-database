'use client';

import type { IDiet, IFood } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import { TrashIcon } from '../../Icons';
import AreaInput from '../AreaInput';
import { isEmpty, put } from '../draft';
import ItemName from '../ItemName';
import TextInput from '../TextInput';
import type { IItemName } from '../useItemNames';
import DietFieldsHandles from './handles';

interface IProps {
  value: IDiet | undefined;
  items: IItemName[];
  onChange: (next: IDiet | undefined) => void;
}

const GROUPS = [
  ['accepted', 'Aceitos'],
  ['preferred', 'Preferidos'],
  ['unsuitable', 'Inadequados'],
] as const;

const DietFields = ({ value, items, onChange }: IProps) => {
  const handles = useCssHandles(DietFieldsHandles);
  const diet = value ?? {};
  const write = <K extends keyof IDiet>(key: K, next: IDiet[K] | undefined) => {
    const all = put(diet, key, next);
    onChange(isEmpty(all) ? undefined : all);
  };

  return (
    <div className={handles.smfDiet} data-path="diet">
      <TextInput
        label="Tipo de dieta"
        path="diet.type"
        value={diet.type}
        onChange={(text) => write('type', text)}
      />
      {GROUPS.map(([key, title], group) => {
        const foods = diet[key] ?? [];
        const set = (list: IFood[]) =>
          write(key, list.length ? list : undefined);
        return (
          <div key={key} className={handles.smfDietGroup}>
            <h4 className={handles.smfDietTitle}>{title}</h4>
            {group === 0 && (
              <p className={handles.smfDietHint}>
                Escreva o nome. Se o item existir no catálogo, dá para ligar os
                dois.
              </p>
            )}
            {foods.map((food, i) => {
              const change = (next: IFood) =>
                set(foods.map((f, j) => (j === i ? next : f)));
              const path = `diet.${key}[${i}]`;
              return (
                <div key={i} className={handles.smfDietRow}>
                  <ItemName
                    label="Alimento"
                    path={`${path}.name`}
                    name={food.name}
                    itemSlug={food.itemSlug}
                    items={items}
                    onChange={(name, itemSlug) =>
                      change(put({ ...food, name }, 'itemSlug', itemSlug))
                    }
                  />
                  <TextInput
                    label="Observação"
                    path={`${path}.note`}
                    value={food.note}
                    onChange={(note) => change(put(food, 'note', note))}
                  />
                  <button
                    type="button"
                    className={handles.smfDietRemove}
                    aria-label={`Remover ${food.name || 'alimento'}`}
                    onClick={() => set(foods.filter((_, j) => j !== i))}
                  >
                    <TrashIcon />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className={handles.smfDietAdd}
              onClick={() => set([...foods, { name: '' }])}
            >
              Adicionar alimento
            </button>
          </div>
        );
      })}
      <AreaInput
        label="Observações e condições especiais"
        path="diet.notes"
        value={diet.notes}
        onChange={(text) => write('notes', text)}
      />
    </div>
  );
};

export default DietFields;
