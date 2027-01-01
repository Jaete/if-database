'use client';

import { useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { IArchetypeChoice, IClassChoice } from '@/lib/catalogChoice';
import type { IClassView } from '@/lib/classView/types';
import { isCatalogView } from '@/lib/classView/catalog';
import { pageOfItem } from '@/lib/classView/pages';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useClassScreen } from './useClassScreen';
import { useDeityOverlay } from './useDeityOverlay';
import type { IScreenEdit, IScreenMeta, IScreenSheet } from './types';
import { TextLinkContext } from '../GameText/textLink';
import { ArrowLeftIcon, PencilIcon } from '../Icons';
import SearchBox from '../SearchBox';
import Archetypes from './Archetypes';
import Catalog from './Catalog';
import Lens from './Lens';
import Levels from './Levels';
import Overview from './Overview';
import Pendings from './Pendings';
import Reader from './Reader';
import Rules from './Rules';
import SpellPage from './SpellPage';
import { deityLink } from './deityMentions';
import { newSpellCache } from './SpellPage/useSpell';
import ClassScreenHandles from './handles';
import '@/styles/components/classScreen.scss';

// Only classes that follow a deity ever load it.
const DeityLayer = dynamic(() => import('./DeityLayer'), { ssr: false });

interface IProps {
  view: IClassView;
  meta?: IScreenMeta;
  sheets?: IScreenSheet[];
  /** Where the class picker lives. The embed uses `/embed/classes`. */
  basePath?: string;
  compact?: boolean;
  /** Opened over the picker: the back pill closes instead of navigating. */
  onBack?: () => void;
  edit?: IScreenEdit;
  choice?: IClassChoice | IArchetypeChoice;
  onOpenOrders?: () => void;
  onOpenRelation?: (listId: string) => void;
  /** Extra blocks of the stored document. */
  strip?: (openArchetypes: () => void) => ReactNode;
  about?: ReactNode;
  candidate?: ReactNode;
}

/**
 * The class page: a fixed shell with a rail of pages, a lens on "my character"
 * and a reader. What scrolls depends on the size of the box it is in.
 */
const ClassScreen = ({
  view,
  meta,
  sheets = [],
  basePath = '/classes',
  compact = false,
  onBack,
  edit,
  choice,
  onOpenOrders,
  onOpenRelation,
  strip,
  about,
  candidate,
}: IProps) => {
  const handles = useCssHandles(ClassScreenHandles);
  const overlaid = !!onBack || !!choice;
  const [spellCache] = useState(newSpellCache);
  const { rootRef, searchRef, ...screen } = useClassScreen({
    view,
    sheets,
    edit,
    choice,
    hasCandidate: !!candidate,
    syncHash: !overlaid,
    replaceHistory: compact,
    onOpenOrders,
    onOpenRelation,
  });
  const { chapter, chapters, layer, mode, catalog, go, openPage } = screen;
  // The embed's modal can be closed at any time: no history entries there.
  const deity = useDeityOverlay(!compact);
  const mentions = view.devotion ? deityLink(deity.open, handles.csLink) : null;
  const { name } = view.header;

  const back = (
    <>
      <ArrowLeftIcon />
      <span className={handles.csBackLabel}>Classes</span>
    </>
  );

  const reading = layer ? screen.byKey.get(layer) : undefined;
  // While searching, the pages count what was found in each.
  const countOf = (id: string, count: number) =>
    chapter === 'busca' && catalog && isCatalogView(id)
      ? catalog.found.filter((i) => pageOfItem(view, i) === id).length
      : count;

  const links = (className: string, rail: boolean) =>
    chapters.map((c) => (
      <a
        key={c.id}
        href={`#${c.id}`}
        className={className}
        aria-current={c.id === chapter ? 'page' : undefined}
        onClick={(event) => {
          event.preventDefault();
          openPage(c.id);
        }}
      >
        <b>{rail ? c.label : c.short}</b>
        {(c.count > 0 || (chapter === 'busca' && isCatalogView(c.id))) && (
          <span>{countOf(c.id, c.count)}</span>
        )}
        {rail && <small>{c.question}</small>}
      </a>
    ));

  const modifiers = [
    compact && 'compact',
    // The app's menu button floats over the top left corner.
    !compact && !overlaid && 'inset',
    reading && 'reading',
  ]
    .filter(Boolean)
    .map((m) => ` ${applyModifiers(handles.cs, m as string)}`)
    .join('');

  return (
    <TextLinkContext value={mentions}>
      <div ref={rootRef} className={`${handles.cs}${modifiers}`}>
        <div className={handles.csFrame}>
          <div className={handles.csTop}>
            {onBack ? (
              <button
                type="button"
                className={handles.csBack}
                onClick={onBack}
                aria-label="Voltar para as classes"
              >
                {back}
              </button>
            ) : (
              <Link
                href={basePath}
                className={handles.csBack}
                prefetch={false}
                aria-label="Voltar para as classes"
              >
                {back}
              </Link>
            )}
            {edit && (
              <button
                type="button"
                className={handles.csEditBtn}
                onClick={edit.overview}
                aria-label="Editar classe"
              >
                <PencilIcon />
                <span className={handles.csBackLabel}>Editar classe</span>
              </button>
            )}
            <div className={handles.csFind}>
              <SearchBox
                ref={searchRef}
                value={screen.query}
                onChange={screen.setQuery}
                label={`Buscar em ${name}`}
                placeholder="Buscar habilidade, magia ou palavra-chave"
                shortcut="/"
              />
            </div>
          </div>

          <div className={handles.csLensBar}>
            <Lens screen={screen} compact />
          </div>

          <div className={handles.csShell} data-cs-scroll="">
            <aside className={handles.csRail}>
              <b className={handles.csRailName}>{name}</b>
              <nav className={handles.csRailNav} aria-label="Páginas da classe">
                {links(handles.csRailLink, true)}
              </nav>
              <Lens screen={screen} />
            </aside>

            <div className={handles.csMain} data-cs-scroll="">
              {strip?.(() => go('arquetipos'))}
              {screen.spell && (
                <SpellPage
                  screen={screen}
                  slug={screen.spell}
                  cache={spellCache}
                  seq={screen.spellSeq}
                  embed={compact}
                />
              )}
              {/* Kept under a spell, so the list comes back as it was. */}
              <div
                className={`${handles.csPage}${
                  screen.spell
                    ? ` ${applyModifiers(handles.csPage, 'under')}`
                    : ''
                }`}
                data-cs-frame=""
                data-cs-scroll=""
              >
                {chapter === 'classe' && (
                  <Overview screen={screen} meta={meta} about={about} />
                )}
                {chapter === 'regras' && <Rules screen={screen} />}
                {isCatalogView(chapter) && <Catalog screen={screen} />}
                {chapter === 'niveis' && <Levels screen={screen} />}
                {chapter === 'arquetipos' && <Archetypes screen={screen} />}
                {chapter === 'pendencias' && (
                  <Pendings screen={screen} candidate={candidate} />
                )}
              </div>
            </div>
          </div>

          <nav className={handles.csBottom} aria-label="Páginas da classe">
            {links(handles.csBottomLink, false)}
          </nav>

          {reading && (
            <>
              <div
                className={handles.csScrim}
                onClick={screen.closeReader}
                aria-hidden="true"
              />
              <Reader
                key={reading.key}
                screen={screen}
                item={reading}
                // On the phone the list keeps giving "previous" and "next".
                seq={
                  mode === 'phone' && catalog?.seq.includes(reading)
                    ? catalog.seq
                    : undefined
                }
              />
            </>
          )}
          {screen.toast && (
            <div className={handles.csToast} role="status">
              {screen.toast}
            </div>
          )}
        </div>
        {deity.slug !== null && (
          // Its own texts are the Pantheon's: no class links in them.
          <TextLinkContext value={null}>
            <DeityLayer
              slug={deity.slug}
              onSlugChange={deity.change}
              onClose={deity.close}
            />
          </TextLinkContext>
        )}
      </div>
    </TextLinkContext>
  );
};

export default ClassScreen;
