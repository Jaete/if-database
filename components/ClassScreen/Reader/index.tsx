'use client';

import { Fragment, useContext, useEffect, useRef, type ReactNode } from 'react';
import { plainText, type IRepItem } from '@/lib/classView/screen';
import { abilityPost } from '@/lib/classPost';
import { labelOf } from '@/lib/classView/usage';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { trapTab } from '@/lib/trapTab';
import type { IScreen } from '../useClassScreen';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '../../Icons';
import ClassDescription from '../../ClassDescription';
import PowerUsage from '../../PowerUsage';
import EditTools from '../EditTools';
import { TextLinkContext } from '../../GameText/textLink';
import Folio from '../Folio';
import ScreenHandles from '../handles';
import ReaderHandles from './handles';
import '@/styles/components/classReader.scss';

interface IProps {
  screen: IScreen;
  item: IRepItem;
  /** `column`: beside the list. `layer`: over the page (the phone too). */
  variant?: 'column' | 'layer';
  /** What "previous" and "next" walk; absent, the item's own group. */
  seq?: IRepItem[];
  /** Over a page with no list: the way back to what was there. */
  back?: string;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The reading of one ability: header, the text in pages and the way on. */
const Reader = ({ screen, item, variant = 'layer', seq, back }: IProps) => {
  const handles = useCssHandles(ReaderHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, items, edit, level, byKey } = screen;
  const { power, archetype } = item;
  const ref = useRef<HTMLElement>(null);
  const mentions = useContext(TextLinkContext);
  const layer = variant === 'layer';
  // On the phone the reading covers the screen and holds the focus.
  const modal = layer && screen.mode === 'phone';

  useEffect(() => {
    if (layer || back) ref.current?.focus({ preventScroll: true });
  }, [layer, back, item.key]);

  // Other abilities named in the text become links.
  const named = items.filter(
    // Spells have no reader page to link to.
    (i) => i.key !== item.key && !i.linked && i.power.name.includes(' ')
  );
  const byName = new Map(named.map((i) => [i.power.name, i]));
  const nameRe = named.length
    ? new RegExp(
        `(${[...byName.keys()]
          .sort((a, b) => b.length - a.length)
          .map(escapeRe)
          .join('|')})`
      )
    : null;
  const linkify = (
    text: string,
    rest: (text: string) => ReactNode
  ): ReactNode =>
    nameRe
      ? text.split(nameRe).map((part, i) =>
          i % 2 ? (
            <button
              key={i}
              type="button"
              className={shared.csLink}
              onClick={() => screen.openItem(byName.get(part)!)}
            >
              {part}
            </button>
          ) : (
            <Fragment key={i}>{rest(part)}</Fragment>
          )
        )
      : rest(text);

  const facts: [string, string][] = [];
  const fact = (label: string, value?: string) => {
    if (value) facts.push([label, value]);
  };
  fact('Requisito', power.requirements.join('; '));
  if (/falha|\bCD\b|resistência/i.test(power.description)) {
    fact('CD', archetype?.dc);
  }
  fact(
    'Repetição',
    power.repeatable
      ? power.repeatable.distinctChoice
        ? 'Pode repetir, com outra escolha'
        : 'Pode ser pego mais de uma vez'
      : undefined
  );

  const choices = [
    ...view.choices,
    ...view.archetypes.flatMap((a) => a.choices),
  ].filter(
    (c) =>
      c.powerId === power.id &&
      item.scope !== 'tal' &&
      !item.tab.startsWith('l.')
  );

  const linked = [
    ...power.improves.flatMap((o) => items.filter((i) => i.power.id === o.id)),
    ...items.filter(
      (i) =>
        i.key !== item.key &&
        (i.power.improves.some((o) => o.id === power.id) ||
          (power.name.includes(' ') &&
            i.power.description.includes(power.name)))
    ),
  ].filter((v, i, all) => all.indexOf(v) === i);

  const siblings = seq ?? items.filter((i) => i.scope === item.scope);
  const at = siblings.indexOf(item);
  const previous = siblings[at - 1];
  const next = siblings[at + 1];

  const copy = async () => {
    const text = abilityPost({
      name: power.name,
      head: [labelOf(power).text, power.cost].filter(Boolean).join(', '),
      summary: power.summary,
      description: power.description,
      tables: power.tables,
      fallback: plainText(power),
    });
    try {
      await navigator.clipboard.writeText(text);
      screen.notify('Copiado.');
    } catch {
      screen.notify('O navegador bloqueou a cópia.');
    }
  };

  const crumbName = archetype ? (
    <button
      type="button"
      className={shared.csLink}
      onClick={() => screen.go(`arq-${archetype.id}`)}
    >
      {archetype.name}
    </button>
  ) : (
    (power.group ?? item.from)
  );

  return (
    <aside
      ref={ref}
      className={`${handles.csRead} ${applyModifiers(handles.csRead, variant)}`}
      tabIndex={-1}
      aria-label={`Leitura: ${power.name}`}
      {...(modal && {
        role: 'dialog',
        'aria-modal': true,
        onKeyDown: (event) => trapTab(event, event.currentTarget),
      })}
      // The embed bridge: with the panel open, the forum modal keeps Escape.
      {...((layer || back) && { 'data-inner-open': true })}
    >
      <header className={handles.csReadHead}>
        <div>
          {back && (
            <button
              type="button"
              className={`${shared.csLink} ${handles.csReadReturn}`}
              onClick={screen.closeReader}
            >
              <ChevronLeftIcon />
              {back}
            </button>
          )}
          <p className={handles.csReadCrumb}>
            {crumbName}
            {item.level ? `, nível ${item.level}` : ''}
          </p>
          <h3>{power.name}</h3>
        </div>
        <div className={handles.csReadTools}>
          {edit && (
            <EditTools
              name={power.name}
              onEdit={() => edit.power(item.scope, item.index)}
              onRemove={
                edit.removePower &&
                (() => edit.removePower!(item.scope, item.index))
              }
            />
          )}
          {layer && (
            <button
              type="button"
              className={handles.csReadClose}
              onClick={screen.closeReader}
              aria-label="Fechar"
            >
              <CloseIcon />
            </button>
          )}
        </div>
      </header>

      <Folio key={item.key} max={1} min={300} className={handles.csReadBody}>
        {power.tags.length > 0 && (
          <div className={handles.csReadTags}>
            {power.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                title={`Ver tudo com ${tag}`}
                onClick={() => screen.showCatalog('busca', { tag })}
              >
                [{tag}]
              </button>
            ))}
          </div>
        )}

        {mentions && view.devotion?.powerId === power.id && (
          <p className={shared.csNote}>
            Escolha a sua: {mentions('divindades', (rest) => rest)} e suas
            Ordens.
          </p>
        )}
        <div className={handles.csReadUse}>
          <PowerUsage
            usage={power}
            extra={facts}
            showNone={
              view.edition === 2 &&
              (power.kind === 'ability' || power.kind === 'technique')
            }
            openPower={(powerId) => {
              const other = items.find((i) => i.power.id === powerId);
              return other && (() => screen.openItem(other));
            }}
          />
        </div>

        {item.level > level && (
          <p className={shared.csNote}>
            Seu {view.header.name} está no nível {level}. Isto chega no nível{' '}
            {item.level}.
          </p>
        )}

        {power.summary && power.description && (
          <>
            <h4>Resumo mecânico</h4>
            <ClassDescription
              text={power.summary}
              renderText={linkify}
              staff={!!view.staff}
            />
            <h4>Descrição completa</h4>
          </>
        )}
        <ClassDescription
          text={power.description || power.summary}
          tables={power.tables.map((t) => ({ headers: t.head, rows: t.rows }))}
          renderText={linkify}
          staff={!!view.staff}
        />
        {!power.description && !power.summary && !power.tables.length && (
          <p className={shared.csNote}>Sem descrição registrada.</p>
        )}
        {choices.map((c) => (
          <div key={c.id} className={handles.csReadOptions}>
            <h4>
              {c.name}{' '}
              {edit?.fields && (
                <EditTools
                  name={c.name}
                  onEdit={() =>
                    edit.fields!(`choice:${c.id}`, ['name', 'options'], c.name)
                  }
                />
              )}
            </h4>
            {c.options.length > 0 || c.freeText ? (
              <ul>
                {c.options.map((o) => (
                  <li key={o.id}>{o.name}</li>
                ))}
                {c.freeText && <li>Outra, escrita por você</li>}
              </ul>
            ) : (
              <p className={shared.csNote}>Ainda sem opções cadastradas.</p>
            )}
          </div>
        ))}

        {power.staff && (
          <p className={shared.csPend}>
            {power.staff.ref && <b>{power.staff.ref}. </b>}
            {[...power.staff.pending, ...(power.staff.notes ?? [])].join(' ') ||
              'Sem pendências.'}
          </p>
        )}

        {linked.length > 0 && (
          <p className={shared.csNote}>
            Ligada a{' '}
            {linked.slice(0, 6).map((other, i) => (
              <Fragment key={other.key}>
                {i > 0 && ', '}
                <button
                  type="button"
                  className={shared.csLink}
                  onClick={() => byKey.has(other.key) && screen.openItem(other)}
                >
                  {other.power.name}
                </button>
              </Fragment>
            ))}
          </p>
        )}
      </Folio>

      <footer className={handles.csReadFoot}>
        {previous ? (
          <button
            type="button"
            className={shared.csLink}
            onClick={() => screen.openItem(previous)}
          >
            <ChevronLeftIcon />
            {previous.power.name}
          </button>
        ) : (
          <span />
        )}
        <button type="button" className={shared.csBtn} onClick={copy}>
          Copiar para o post
        </button>
        {next ? (
          <button
            type="button"
            className={shared.csLink}
            onClick={() => screen.openItem(next)}
          >
            {next.power.name}
            <ChevronRightIcon />
          </button>
        ) : (
          <span />
        )}
      </footer>
    </aside>
  );
};

export default Reader;
