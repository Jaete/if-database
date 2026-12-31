'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { IClassViewArchetype } from '@/lib/classView/types';
import type { IRepItem } from '@/lib/classView/screen';
import type { IScreen } from '../../useClassScreen';
import ClassDescription from '../../../ClassDescription';
import CatalogItem from '../../Catalog/Items';
import CatalogHandles from '../../Catalog/handles';
import EditTools from '../../EditTools';
import ScreenHandles from '../../handles';
import PowersHandles from './handles';

interface IProps {
  screen: IScreen;
  archetype: IClassViewArchetype;
}

/** What an archetype gives: abilities, rules, choices and its techniques. */
const Powers = ({ screen, archetype: a }: IProps) => {
  const handles = useCssHandles(PowersHandles);
  const catalog = useCssHandles(CatalogHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, items, edit } = screen;
  const abilities = items.filter((i) => i.scope === `a.${a.id}`);
  const exclusive = items.filter((i) => i.scope === `x.${a.id}`);

  const group = (title: string, note: string, list: IRepItem[]) => {
    const row = (item: IRepItem) => (
      <CatalogItem
        key={item.key}
        screen={screen}
        item={item}
        row
        meta={item.level ? `nível ${item.level}` : undefined}
      />
    );
    const [first, ...rest] = list;
    return (
      <div className={catalog.csCatGroup}>
        {/* A title is never left at the foot of a column. */}
        <div data-keep="">
          <div className={catalog.csCatGroupHead} data-hd={title}>
            <h3>{title}</h3>
            <span>{note}</span>
          </div>
          {first && row(first)}
        </div>
        {rest.map(row)}
      </div>
    );
  };

  return (
    <div className={handles.csPowers}>
      {(abilities.length > 0 || edit?.addPower) &&
        group('Habilidades', 'chegam sozinhas, por nível', abilities)}
      {edit?.addPower && (
        <EditTools add="Habilidade" onAdd={() => edit.addPower!(`a.${a.id}`)} />
      )}
      {a.sharedRules.map((rule, index) => (
        <div key={rule.id} className={handles.csPowersRule}>
          <h4>{rule.name}</h4>
          {edit?.fields && (
            <EditTools
              name={rule.name}
              onEdit={() => edit.power(`s.${a.id}`, index)}
            />
          )}
          <ClassDescription
            staff={!!view.staff}
            text={rule.description}
            tables={rule.tables.map((t) => ({
              headers: t.head,
              rows: t.rows,
            }))}
          />
        </div>
      ))}
      {a.choices.map((c) => (
        <div key={c.id} className={handles.csPowersRule}>
          <h4>{c.name}</h4>
          {edit?.fields && (
            <EditTools
              name={c.name}
              onEdit={() =>
                edit.fields!(`choice:${c.id}`, ['name', 'options'], c.name)
              }
            />
          )}
          {c.options.length > 0 ? (
            <ul className={handles.csChoices}>
              {c.options.map((o) => (
                <li key={o.id}>{o.name}</li>
              ))}
            </ul>
          ) : (
            <p className={shared.csNote}>Ainda sem opções cadastradas.</p>
          )}
        </div>
      ))}
      {exclusive.length > 0 &&
        group('Técnicas exclusivas', 'se você escolher', exclusive)}
    </div>
  );
};

export default Powers;
