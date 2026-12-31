'use client';

import { useEffect, useRef } from 'react';
import type { ICatalogSection, TCatalogView } from '@/lib/classView/catalog';
import { COSTS, type IRepItem } from '@/lib/classView/screen';
import { capitalize, KIND_INFO, KIND_ORDER } from '@/lib/classView/usage';
import { thumbImageUrl } from '@/lib/imageUrl';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IScreen } from '../useClassScreen';
import ClassDescription from '../../ClassDescription';
import Dropdown from '../../Dropdown';
import ToggleSwitch from '../../ToggleSwitch';
import EditTools from '../EditTools';
import Folio from '../Folio';
import Reader from '../Reader';
import ScreenHandles from '../handles';
import CatalogItem from './Items';
import CatalogHandles from './handles';
import '@/styles/components/classCatalog.scss';

interface IProps {
  screen: IScreen;
}

const TITLES: Record<TCatalogView, string> = {
  habilidades: 'Habilidades',
  tecnicas: 'Técnicas',
  magias: 'Magias',
  busca: 'Busca',
};

const sorted = (values: string[]) =>
  [...new Set(values)].sort((a, b) => a.localeCompare(b, 'pt-BR'));

/**
 * One piece for Habilidades, Técnicas, Magias and the search: the strip of
 * groups, the filters and either the whole index or the rows with a reader.
 */
const Catalog = ({ screen }: IProps) => {
  const handles = useCssHandles(CatalogHandles);
  const shared = useCssHandles(ScreenHandles);
  const root = useRef<HTMLDivElement>(null);
  const { view, edit, query, filters, patch, level, arc, reveal, mode } =
    screen;
  const catalog = screen.catalog!;
  const page = screen.chapter as TCatalogView;
  const { all, found, tabs, group, sections, rows, seq, selected } = catalog;

  // Choosing a line of the index replaces it: keep the focus on the item.
  useEffect(() => {
    if (!reveal || document.activeElement !== document.body) return;
    root.current
      ?.querySelector<HTMLElement>('[aria-current="true"]')
      ?.focus({ preventScroll: true });
  }, [reveal, group]);

  const count = (test: (i: IRepItem) => boolean) => all.filter(test).length;
  const options = (
    values: string[],
    test: (i: IRepItem, v: string) => boolean
  ) =>
    sorted(values).map((value) => ({
      value,
      label: value,
      count: count((i) => test(i, value)),
    }));

  const select = (
    label: string,
    key: 'archetype' | 'activation' | 'cost' | 'tag' | 'school' | 'func',
    list: Parameters<typeof Dropdown>[0]['options'],
    min = 2,
    searchLabel?: string
  ) =>
    (list.length >= min || !!filters[key]) && (
      <div className={handles.csCatSelect}>
        <Dropdown
          label={label}
          value={filters[key]}
          onChange={(next) => patch({ [key]: next })}
          options={[{ value: '', label }, ...list]}
          searchLabel={searchLabel}
        />
      </div>
    );

  const archetypes = view.archetypes
    .filter((a) => all.some((i) => i.archetype?.id === a.id))
    .map((a) => ({
      value: a.id,
      label: a.name,
      image: a.image && thumbImageUrl(a.image.url, 320),
      count: count((i) => i.archetype?.id === a.id),
    }));
  const activations = KIND_ORDER.map((value) => ({
    value,
    label: KIND_INFO[value].name,
    hint: capitalize(KIND_INFO[value].note),
    count: count((i) => i.kinds.includes(value)),
  })).filter((o) => o.count);
  const costs = all.some((i) => i.power.cost)
    ? COSTS.map(([value, label]) => ({
        value,
        label,
        count: count((i) => i.cost === value),
      })).filter((o) => o.count)
    : [];

  const arcName = view.archetypes.find((a) => a.id === arc)?.name;
  const dirty = Object.values(filters).some(Boolean);
  const status =
    page === 'busca'
      ? `${found.length} ${found.length === 1 ? 'resultado' : 'resultados'}${
          query ? ` para “${query}”` : filters.tag ? ` com ${filters.tag}` : ''
        }`
      : dirty
        ? `${found.length} de ${all.length}`
        : '';

  const listIndex = view.lists.findIndex((l) => `l.${l.id}` === group);
  const list = view.lists[listIndex];
  const relations =
    page === 'habilidades'
      ? view.lists
          .map((l, index) => ({ ...l, index }))
          .filter((l) => l.kind === 'relacao')
      : [];
  const onAbilities = page === 'habilidades';
  const addable = !!edit?.addPower;

  const tools = (
    <div className={handles.csCatTools}>
      {all.some((i) => i.level > 1 || i.archetype) && (
        <div className={handles.csCatOnly}>
          <ToggleSwitch
            label={`Só ${arcName ? `${arcName} e gerais, ` : ''}até o nível ${level}`}
            checked={filters.only}
            onChange={(only) => patch({ only })}
          />
        </div>
      )}
      {page === 'magias' && (
        <>
          {select(
            'Escola',
            'school',
            options(
              all.flatMap((i) => i.power.schools ?? []),
              (i, v) => !!i.power.schools?.includes(v)
            )
          )}
          {select(
            'Função',
            'func',
            options(
              all.flatMap((i) => i.power.functions ?? []),
              (i, v) => !!i.power.functions?.includes(v)
            )
          )}
        </>
      )}
      {(page === 'habilidades' || page === 'tecnicas') &&
        select('Arquétipo', 'archetype', archetypes, 2, 'Procurar arquétipo')}
      {select('Ativação', 'activation', activations)}
      {(page === 'habilidades' || page === 'tecnicas') &&
        select('Custo', 'cost', costs)}
      {page !== 'magias' &&
        select(
          'Palavra-chave',
          'tag',
          options(
            all.flatMap((i) => i.power.tags),
            (i, v) => i.power.tags.includes(v)
          ),
          1,
          'Procurar palavra-chave'
        )}
      {relations.map((l) => (
        <span key={l.id} className={handles.csCatListHead}>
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
        </span>
      ))}
      {addable && onAbilities && (group === 'all' || group === 'base') && (
        <EditTools add="Característica" onAdd={() => edit!.addPower!('base')} />
      )}
      {addable && onAbilities && (group === 'all' || group === 'tal') && (
        <EditTools add="Talento" onAdd={() => edit!.addPower!('tal')} />
      )}
      {addable && list && !list.linked && (
        <EditTools
          add={
            list.kind === 'magias'
              ? 'Magia'
              : list.kind === 'habilidades'
                ? 'Habilidade'
                : 'Item'
          }
          onAdd={() => edit!.addPower!(group)}
        />
      )}
      {edit?.list && (onAbilities || page === 'magias') && (
        <EditTools add="Lista" onAdd={() => edit.list!(-1)} />
      )}
    </div>
  );

  const metaOf = (section: ICatalogSection, item: IRepItem) => {
    if (page === 'busca') return item.from;
    // Under an archetype the level is the news; under a level, nothing.
    return item.archetype && item.level && section.level === undefined
      ? `nível ${item.level}`
      : undefined;
  };

  const groups = (row: boolean) =>
    sections.map((section, n) => {
      const item = (i: IRepItem) => (
        <CatalogItem
          key={i.key}
          screen={screen}
          item={i}
          row={row}
          meta={metaOf(section, i)}
          leveled={section.level !== undefined || page === 'magias'}
        />
      );
      const [first, ...rest] = section.items;
      const opens =
        !row && !!tabs.find((t) => t.id === section.tab) && section.tab;
      return (
        <div key={section.id} className={handles.csCatGroup}>
          {n > 0 && <div className={handles.csCatGap} />}
          {/* A title is never left at the foot of a column. */}
          <div data-keep="">
            <div className={handles.csCatGroupHead} data-hd={section.title}>
              <h3>
                {opens ? (
                  <button type="button" onClick={() => screen.setGroup(opens)}>
                    {section.title}
                  </button>
                ) : (
                  section.title
                )}
              </h3>
              <span>{section.items.length}</span>
              {section.note && <span>{section.note}</span>}
            </div>
            {item(first)}
          </div>
          {rest.map(item)}
        </div>
      );
    });

  const empty = !found.length;
  const description = list?.description && (
    <ClassDescription text={list.description} staff={!!view.staff} />
  );

  return (
    <>
      <div className={handles.csCatHead}>
        <div className={handles.csCatTitle}>
          <h2>{TITLES[page]}</h2>
          <p className={handles.csCatStatus}>
            <span role="status">{status}</span>
            {(dirty || page === 'busca') && (
              <button
                type="button"
                className={shared.csLink}
                onClick={screen.clearFilters}
              >
                {dirty ? 'Limpar filtros' : 'Sair da busca'}
              </button>
            )}
          </p>
        </div>
        {tools}
      </div>

      <div ref={root} className={handles.csCat}>
        {page !== 'busca' && (
          <div
            className={handles.csCatStrip}
            role="group"
            aria-label={`Grupos de ${TITLES[page]}`}
          >
            {[
              {
                id: 'all',
                label: 'Todas',
                note: 'índice completo',
                items: found,
              },
              ...tabs,
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={handles.csCatTab}
                aria-current={group === tab.id ? 'true' : undefined}
                disabled={
                  !tab.items.length && group !== tab.id && !(addable && !dirty)
                }
                onClick={() => screen.setGroup(tab.id)}
              >
                <b>
                  {tab.label}
                  <i>{tab.items.length}</i>
                </b>
                <small>{tab.note}</small>
              </button>
            ))}
          </div>
        )}

        {list && edit?.list && !list.linked && (
          <div className={handles.csCatListHead}>
            <h3>{list.name}</h3>
            <EditTools
              name={list.name}
              onEdit={() => edit.list?.(listIndex)}
              onRemove={() => edit.removeList?.(listIndex)}
            />
          </div>
        )}

        {empty ? (
          <div className={handles.csCatList}>
            {description}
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
                (dirty || query) && 'Tente outra palavra ou limpe os filtros.'
              )}
            </p>
          </div>
        ) : !rows ? (
          <Folio
            key={`${page}:all`}
            min={page === 'magias' ? 162 : 230}
            gap={page === 'magias' ? 12 : 28}
            densities={
              page === 'magias' ? ['', '1'] : ['s3', 's2', 's1', '', '1']
            }
            reveal={reveal}
            className={`${handles.csIndex}${
              page === 'magias'
                ? ''
                : ` ${applyModifiers(handles.csIndex, 'rich')}`
            }`}
          >
            {groups(false)}
          </Folio>
        ) : (
          <div
            className={`${handles.csCatDuo}${
              seq.length && mode !== 'phone'
                ? ` ${applyModifiers(handles.csCatDuo, 'read')}`
                : ''
            }`}
          >
            <Folio
              key={`${page}:${group}`}
              min={300}
              max={seq.length ? 2 : 3}
              densities={['', '2', '1']}
              reveal={reveal}
            >
              {description}
              {groups(true)}
            </Folio>
            {selected && mode !== 'phone' && (
              <Reader
                screen={screen}
                item={selected}
                variant="column"
                seq={seq}
              />
            )}
          </div>
        )}
      </div>
    </>
  );
};

export default Catalog;
