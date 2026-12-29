'use client';

import { Fragment } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { highlight, type IRepItem } from '@/lib/classView/screen';
import { NO_ACTIVATION } from '@/lib/classView/usage';
import type { IScreen } from '../useClassScreen';
import ActivationLabel, { ActivationWatch } from '../../ActivationLabel';
import EditTools from '../EditTools';
import PowerRowsHandles from './handles';
import '@/styles/components/powerRows.scss';

interface IProps {
  screen: IScreen;
  items: IRepItem[];
  /** Shows where each one comes from and marks the search hits. */
  inSearch?: boolean;
}

/** The one ability row used across the screen. */
const PowerRows = ({ screen, items, inSearch }: IProps) => {
  const handles = useCssHandles(PowerRowsHandles);
  const query = inSearch ? screen.query.trim() : '';

  const mark = (text: string) =>
    highlight(text, query).map(([chunk, hit], i) =>
      hit ? <mark key={i}>{chunk}</mark> : <Fragment key={i}>{chunk}</Fragment>
    );

  const snippet = (item: IRepItem) => {
    if (!query) return item.lead;
    const text = item.lead;
    const word = query.split(/\s+/)[0].toLowerCase();
    const at = text.toLowerCase().indexOf(word);
    return at > 70
      ? `… ${text.slice(text.lastIndexOf(' ', at - 35) + 1)}`
      : text;
  };

  const row = (item: IRepItem) => {
    const { power, level } = item;
    const has = level <= screen.level;
    // Talents, spells and list items never had an activation to miss.
    const emptyText =
      screen.view.edition === 2 &&
      (power.kind === 'ability' || power.kind === 'technique')
        ? NO_ACTIVATION
        : undefined;
    return (
      <li key={item.key} className={handles.csRow}>
        <button
          type="button"
          className={handles.csRowBtn}
          aria-current={screen.open === item.key ? 'true' : undefined}
          aria-haspopup={power.spell ? 'dialog' : undefined}
          onClick={() => screen.openItem(item)}
        >
          <span
            className={`${handles.csRowLevel}${
              level && has
                ? ` ${applyModifiers(handles.csRowLevel, 'has')}`
                : ''
            }`}
          >
            {level ? (
              <>
                <span aria-hidden="true">{level}</span>
                <span data-sr>
                  Nível {level}, {has ? 'disponível' : 'ainda bloqueada'}.{' '}
                </span>
              </>
            ) : (
              <span aria-hidden="true">◆</span>
            )}
          </span>
          <span className={handles.csRowHead}>
            <b>{mark(power.name)}</b>
            {inSearch && (
              <em className={handles.csRowFrom}>
                {mark(item.from)}
                {item.tab === 'tec' && item.archetype ? ', técnica' : ''}
              </em>
            )}
            {power.requirements.length > 0 && (
              <em className={handles.csRowFrom}>
                Requer {power.requirements.join(', ')}
              </em>
            )}
          </span>
          <span className={handles.csRowWatch}>
            <ActivationWatch usage={power} />
          </span>
          {item.lead && (
            <span className={handles.csRowLead}>{mark(snippet(item))}</span>
          )}
          <span className={handles.csRowUse}>
            <ActivationLabel
              usage={power}
              emptyText={power.spell ? 'Ler a magia' : emptyText}
            />
            {power.cost && <b className={handles.csRowCost}>{power.cost}</b>}
          </span>
        </button>
        {screen.edit && !item.linked && (
          <EditTools
            name={power.name}
            onEdit={() => screen.edit!.power(item.scope, item.index)}
            onRemove={
              screen.edit.removePower &&
              (() => screen.edit!.removePower!(item.scope, item.index))
            }
          />
        )}
      </li>
    );
  };

  return <ul className={handles.csRows}>{items.map(row)}</ul>;
};

export default PowerRows;
