'use client';

import { useState } from 'react';
import { COSTS } from '@/lib/classView/screen';
import { capitalize, KIND_INFO, KIND_ORDER } from '@/lib/classView/usage';
import { thumbImageUrl } from '@/lib/imageUrl';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IScreen } from '../useClassScreen';
import { useRepertoire, type IRepGroup } from './useRepertoire';
import { ActivationIcon } from '../../Icons';
import ClassDescription from '../../ClassDescription';
import Dropdown from '../../Dropdown';
import Segmented from '../../Segmented';
import ToggleSwitch from '../../ToggleSwitch';
import PowerRows from '../PowerRows';
import EditTools from '../EditTools';
import ScreenHandles from '../handles';
import RepertoireHandles from './handles';
import '@/styles/components/classRepertoire.scss';

interface IProps {
  screen: IScreen;
}

/** A collapsible group; the rows only exist while it is open. */
const Group = ({
  screen,
  group,
  initial,
}: {
  screen: IScreen;
  group: IRepGroup;
  initial: boolean;
}) => {
  const handles = useCssHandles(RepertoireHandles);
  const [open, setOpen] = useState(initial);
  return (
    <details
      className={handles.csGroup}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <h3>{group.title}</h3>
        <span>
          {group.items.length}
          {group.note ? `, ${group.note.toLowerCase()}` : ''}
        </span>
      </summary>
      {open && <PowerRows screen={screen} items={group.items} inSearch />}
    </details>
  );
};

/** Everything the class can do, searchable and filterable. */
const Repertoire = ({ screen }: IProps) => {
  const handles = useCssHandles(RepertoireHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, items, edit, query, filters, patch, level, arc } = screen;
  const {
    tabs,
    tab,
    groupings,
    group,
    found,
    groups,
    tags,
    inUse,
    canFilterMine,
    dirty,
  } = useRepertoire(screen);

  const arcName = view.archetypes.find((a) => a.id === arc)?.name;
  const listIndex = view.lists.findIndex((l) => `l.${l.id}` === tab);
  const list = view.lists[listIndex];
  const relations = view.lists
    .map((l, index) => ({ ...l, index }))
    .filter((l) => l.kind === 'relacao');
  const count = (test: (i: (typeof items)[number]) => boolean) =>
    items.filter(test).length;
  const few = found.length <= 24;

  const select = (
    label: string,
    value: string,
    key: 'archetype' | 'activation' | 'cost' | 'tag',
    all: string,
    options: Parameters<typeof Dropdown>[0]['options'],
    searchLabel?: string
  ) =>
    options.length > 1 && (
      <Dropdown
        showLabel
        label={label}
        value={value}
        onChange={(next) => patch({ [key]: next })}
        options={[{ value: '', label: all }, ...options]}
        searchLabel={searchLabel}
      />
    );

  const archetypeOptions = view.archetypes
    .filter((a) => items.some((i) => i.archetype?.id === a.id))
    .map((a) => ({
      value: a.id,
      label: a.name,
      hint: a.roles.join(', ') || undefined,
      image: a.image && thumbImageUrl(a.image.url, 320),
    }));
  const activationOptions = KIND_ORDER.map((value) => ({
    value,
    label: KIND_INFO[value].name,
    hint: capitalize(KIND_INFO[value].note),
    mark:
      value === 'feature' ? undefined : (
        <ActivationIcon kind={value} resources={['standard', 'movement']} />
      ),
    count: count((i) => i.kinds.includes(value)),
  })).filter((o) => o.count);
  const costOptions = items.some((i) => i.power.cost)
    ? COSTS.map(([value, label, hint]) => ({
        value,
        label,
        hint: hint || undefined,
        count: count((i) => !i.linked && i.cost === value),
      })).filter((o) => o.count)
    : [];
  const tagOptions = tags.map((t) => ({
    value: t,
    label: t,
    count: count((i) => i.power.tags.includes(t)),
  }));
  const hasFilters =
    archetypeOptions.length > 1 ||
    activationOptions.length > 1 ||
    costOptions.length > 1 ||
    tagOptions.length > 0;

  return (
    <>
      <div className={shared.csHead}>
        <div>
          <h2>Repertório</h2>
          <p>Tudo o que um {view.header.name} pode fazer.</p>
        </div>
      </div>

      <div className={handles.csRepTools}>
        {tabs.length > 1 && (
          <Segmented
            variant="tabs"
            label="Origem"
            value={tab}
            onChange={(next) => patch({ tab: next })}
            options={[
              { value: 'all', label: 'Tudo', count: items.length },
              ...tabs.map((t) => ({
                value: t.id,
                label: t.label,
                count: t.count,
              })),
            ]}
          />
        )}
        {relations.map((l) => (
          <div key={l.id} className={handles.csRepLine}>
            <button
              type="button"
              className={shared.csBtn}
              onClick={() => screen.onOpenRelation?.(l.id)}
            >
              Abrir {l.name}
            </button>
            {edit?.list && (
              <EditTools
                name={l.name}
                onEdit={() => edit.list?.(l.index)}
                onRemove={() => edit.removeList?.(l.index)}
              />
            )}
          </div>
        ))}
        <div className={handles.csRepLine}>
          {canFilterMine && (
            <ToggleSwitch
              label={`Só ${arcName ? `${arcName} e gerais, ` : ''}até o nível ${level}`}
              checked={filters.only}
              onChange={(only) => patch({ only })}
            />
          )}
          {groupings.length > 1 && (
            <div className={handles.csRepGroupBy}>
              <Segmented
                label="Agrupar"
                value={group}
                onChange={(next) => patch({ group: next })}
                options={groupings}
              />
            </div>
          )}
        </div>
        {hasFilters && (
          <details
            className={handles.csRepFilters}
            open={inUse > 0 || undefined}
          >
            <summary>Mais filtros{inUse ? ` (${inUse} em uso)` : ''}</summary>
            <div className={handles.csRepFields}>
              {select(
                'Arquétipo',
                filters.archetype,
                'archetype',
                'Todos',
                archetypeOptions,
                'Procurar arquétipo'
              )}
              {select(
                'Ativação',
                filters.activation,
                'activation',
                'Todas',
                activationOptions
              )}
              {select('Custo', filters.cost, 'cost', 'Todos', costOptions)}
              {tagOptions.length > 0 && (
                <Dropdown
                  showLabel
                  label="Palavra-chave"
                  value={filters.tag}
                  onChange={(tag) => patch({ tag })}
                  options={[{ value: '', label: 'Todas' }, ...tagOptions]}
                  searchLabel="Procurar palavra-chave"
                />
              )}
            </div>
          </details>
        )}
        <div className={handles.csRepLine}>
          <span className={handles.csRepCount} role="status">
            {found.length} {found.length === 1 ? 'resultado' : 'resultados'}
            {query ? ` para “${query}”` : ''}
          </span>
          {dirty && (
            <button
              type="button"
              className={shared.csLink}
              onClick={screen.clearFilters}
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {list && (
        <div className={handles.csRepList}>
          <div className={handles.csRepListHead}>
            <h3>{list.name}</h3>
            {edit?.list && !list.linked && (
              <EditTools
                name={list.name}
                onEdit={() => edit.list?.(listIndex)}
                onRemove={() => edit.removeList?.(listIndex)}
              />
            )}
          </div>
          {list.description && <ClassDescription text={list.description} />}
        </div>
      )}

      {groups.map((g, i) => (
        <Group
          // A new grouping or search starts from its own open state.
          key={`${group}:${tab}:${query ? 'q' : ''}:${g.id}`}
          screen={screen}
          group={g}
          initial={!!query || few || i === 0}
        />
      ))}

      {!groups.length && (
        <p className={shared.csEmpty}>
          Nada encontrado{query ? ` para “${query}”` : ''}.{' '}
          {filters.only ? (
            <button
              type="button"
              className={shared.csLink}
              onClick={() => patch({ only: false })}
            >
              Procurar em todos os níveis e arquétipos
            </button>
          ) : (
            dirty && 'Tente outra palavra ou limpe os filtros.'
          )}
        </p>
      )}

      {edit?.addPower && (
        <div className={handles.csRepLine}>
          {(tab === 'all' || tab === 'base') && (
            <EditTools
              add="Característica"
              onAdd={() => edit.addPower!('base')}
            />
          )}
          {(tab === 'all' || tab === 'tal') && (
            <EditTools add="Talento" onAdd={() => edit.addPower!('tal')} />
          )}
          {list && !list.linked && (
            <EditTools
              add={
                list.kind === 'magias'
                  ? 'Magia'
                  : list.kind === 'habilidades'
                    ? 'Habilidade'
                    : 'Item'
              }
              onAdd={() => edit.addPower!(tab)}
            />
          )}
          {edit.list && <EditTools add="Lista" onAdd={() => edit.list!(-1)} />}
        </div>
      )}
    </>
  );
};

export default Repertoire;
