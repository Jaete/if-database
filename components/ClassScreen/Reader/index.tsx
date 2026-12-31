'use client';

import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { plainText, type IRepItem } from '@/lib/classView/screen';
import { withLooseTables } from '@/lib/classKitEdits/tables';
import { labelOf } from '@/lib/classView/usage';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { trapTab } from '@/lib/trapTab';
import type { IScreen } from '../useClassScreen';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '../../Icons';
import ClassDescription from '../../ClassDescription';
import PowerUsage from '../../PowerUsage';
import EditTools from '../EditTools';
import ScreenHandles from '../handles';
import ReaderHandles from './handles';
import '@/styles/components/classReader.scss';

interface IProps {
  screen: IScreen;
  item: IRepItem;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The reading panel (a bottom sheet on narrow screens) of one ability. */
const Reader = ({ screen, item }: IProps) => {
  const handles = useCssHandles(ReaderHandles);
  const shared = useCssHandles(ScreenHandles);
  const { view, items, edit, level, byKey } = screen;
  const { power, archetype } = item;
  const ref = useRef<HTMLElement>(null);
  // Same breakpoint as classReader.scss: below it the panel is modal.
  const sheet = useMediaQuery('(max-width: 900px)');

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);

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
  const linkify = (text: string): ReactNode =>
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
            <Fragment key={i}>{part}</Fragment>
          )
        )
      : text;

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

  const siblings = items.filter((i) => i.scope === item.scope);
  const at = siblings.indexOf(item);
  const previous = siblings[at - 1];
  const next = siblings[at + 1];

  const copy = async () => {
    const head = [labelOf(power).text, power.cost].filter(Boolean).join(', ');
    const tables = power.tables.map((t) =>
      [t.head, ...t.rows].map((r) => r.join(' | ')).join('\n')
    );
    const summary =
      power.summary && power.description ? `${power.summary}\n\n` : '';
    const text = withLooseTables(power.description, tables.length)
      .replace(/\[\[tabela:(\d+)\]\]/g, (_, n) => tables[Number(n)] ?? '')
      .trim();
    try {
      await navigator.clipboard.writeText(
        `${power.name}${head ? ` (${head})` : ''}\n${summary}${
          text || power.summary || plainText(power)
        }`
      );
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
      className={handles.csRead}
      tabIndex={-1}
      aria-label={`Leitura: ${power.name}`}
      {...(sheet && {
        role: 'dialog',
        'aria-modal': true,
        onKeyDown: (event) => trapTab(event, event.currentTarget),
      })}
      // The embed bridge: with the panel open, the forum modal keeps Escape.
      data-inner-open
    >
      <header className={handles.csReadHead}>
        <div>
          <p className={handles.csReadCrumb}>
            {crumbName}
            {item.level ? `, nível ${item.level}` : ''}
          </p>
          <h2>{power.name}</h2>
        </div>
        <button
          type="button"
          className={handles.csReadClose}
          onClick={screen.closeReader}
          aria-label="Fechar"
        >
          <CloseIcon />
        </button>
      </header>

      {power.tags.length > 0 && (
        <div className={handles.csReadTags}>
          {power.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              title={`Ver tudo com ${tag}`}
              onClick={() => screen.showRepertoire({ tag })}
            >
              [{tag}]
            </button>
          ))}
        </div>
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

      <div className={handles.csReadBody}>
        {power.summary && power.description && (
          <>
            <h3>Resumo mecânico</h3>
            <ClassDescription text={power.summary} renderText={linkify} />
            <h3>Descrição completa</h3>
          </>
        )}
        <ClassDescription
          text={power.description || power.summary}
          tables={power.tables.map((t) => ({ headers: t.head, rows: t.rows }))}
          renderText={linkify}
        />
        {!power.description && !power.summary && !power.tables.length && (
          <p className={shared.csNote}>Sem descrição registrada.</p>
        )}
        {choices.map((c) => (
          <div key={c.id} className={handles.csReadOptions}>
            <h3>
              {c.name}{' '}
              {edit?.fields && (
                <EditTools
                  name={c.name}
                  onEdit={() =>
                    edit.fields!(`choice:${c.id}`, ['name', 'options'], c.name)
                  }
                />
              )}
            </h3>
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
      </div>

      {power.staff && (
        <p className={shared.csPend}>
          {power.staff.ref && <b>{power.staff.ref}. </b>}
          {[...power.staff.pending, ...(power.staff.notes ?? [])].join(' ') ||
            'Sem pendências.'}
        </p>
      )}

      <footer className={handles.csReadFoot}>
        {linked.length > 0 && (
          <p>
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
        <button type="button" className={shared.csBtn} onClick={copy}>
          Copiar para o post
        </button>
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
        <div className={handles.csReadNav}>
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
          {next && (
            <button
              type="button"
              className={shared.csLink}
              onClick={() => screen.openItem(next)}
            >
              {next.power.name}
              <ChevronRightIcon />
            </button>
          )}
        </div>
      </footer>
    </aside>
  );
};

export default Reader;
