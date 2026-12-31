'use client';

import { Fragment } from 'react';
import { highlight, type IRepItem } from '@/lib/classView/screen';
import { labelOf } from '@/lib/classView/usage';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IScreen } from '../useClassScreen';
import { ActivationIcon } from '../../Icons';
import EditTools from '../EditTools';
import CatalogHandles from './handles';

interface IProps {
  screen: IScreen;
  item: IRepItem;
  /** A full row, beside the reader; otherwise a line of the index. */
  row?: boolean;
  /** Where it comes from, after the name. */
  meta?: string;
  /** The section already says the level. */
  leveled?: boolean;
}

/** Above this, the cost does not fit beside the name. */
const LONG_COST = 16;

/** "3 MP" of "3 MP por alvo" becomes "3 MP+". */
const brief = (cost?: string) => {
  const match = /^(\d+ (?:MP|PC|PV))\b(.*)/.exec(cost ?? '');
  return match ? `${match[1]}${match[2].trim() ? '+' : ''}` : '';
};

/** One ability or spell of a catalog list. */
const CatalogItem = ({ screen, item, row, meta, leveled }: IProps) => {
  const handles = useCssHandles(CatalogHandles);
  const { power, level } = item;
  const { catalog, edit } = screen;
  const query = screen.chapter === 'busca' ? screen.query.trim() : '';
  const current =
    catalog?.selected?.key === item.key ||
    screen.last === item.key ||
    screen.layer === item.key ||
    screen.beside === item.key;

  const mark = (text: string) =>
    highlight(text, query).map(([chunk, hit], i) =>
      hit ? <mark key={i}>{chunk}</mark> : <Fragment key={i}>{chunk}</Fragment>
    );

  const far = level > screen.level;
  const shared = {
    type: 'button' as const,
    'aria-current': current ? ('true' as const) : undefined,
    'aria-haspopup': power.spell ? ('dialog' as const) : undefined,
    onClick: () => screen.openItem(item),
  };
  const farNote = far && <span data-sr>, ainda bloqueada</span>;

  if (!row) {
    return (
      <button
        {...shared}
        className={`${handles.csIx}${
          far ? ` ${applyModifiers(handles.csIx, 'far')}` : ''
        }`}
        title={power.spell ? item.lead || undefined : undefined}
      >
        <span className={handles.csIxName}>
          {mark(power.name)}
          {farNote}
        </span>
        <span className={handles.csIxCost}>
          {[leveled || !level ? '' : `N${level}`, brief(power.cost)]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {!power.spell && <span className={handles.csIxText}>{item.lead}</span>}
      </button>
    );
  }

  const usage = labelOf(power);
  const [icon] = usage.marks;
  const note = [meta, power.requirements.length ? 'com requisito' : '']
    .filter(Boolean)
    .join(', ');
  return (
    <div className={handles.csCatRow}>
      <button {...shared} className={handles.csCatRowBtn}>
        <span aria-hidden="true" title={usage.text || undefined}>
          {icon && (
            <ActivationIcon kind={icon.kind} resources={icon.resources} />
          )}
        </span>
        <span className={handles.csCatRowName}>
          <b>{mark(power.name)}</b>
          {note && <em className={handles.csCatRowMeta}>{note}</em>}
          {farNote}
          {usage.text && <span data-sr>, {usage.text}</span>}
        </span>
        <span
          className={`${handles.csCatRowCost}${
            (power.cost?.length ?? 0) > LONG_COST
              ? ` ${applyModifiers(handles.csCatRowCost, 'long')}`
              : ''
          }`}
        >
          {power.cost}
        </span>
        {item.lead && (
          <span className={handles.csCatRowText}>{mark(item.lead)}</span>
        )}
      </button>
      {/* A spell of a list of the document has no reader to edit it from. */}
      {edit && power.spell && !item.linked && (
        <EditTools
          name={power.name}
          onEdit={() => edit.power(item.scope, item.index)}
          onRemove={
            edit.removePower &&
            (() => edit.removePower!(item.scope, item.index))
          }
        />
      )}
    </div>
  );
};

export default CatalogItem;
