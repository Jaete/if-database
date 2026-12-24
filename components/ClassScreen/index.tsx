'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import type { IArchetypeChoice, IClassChoice } from '@/lib/catalogChoice';
import type { IClassView } from '@/lib/classView/types';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useClassScreen } from './useClassScreen';
import type { IScreenEdit, IScreenMeta, IScreenSheet } from './types';
import { ArrowLeftIcon, PencilIcon } from '../Icons';
import SearchBox from '../SearchBox';
import SpellPeek from '../SpellPeek';
import Archetypes from './Archetypes';
import Cover from './Cover';
import Lens from './Lens';
import Levels from './Levels';
import Pendings from './Pendings';
import Reader from './Reader';
import Repertoire from './Repertoire';
import ClassScreenHandles from './handles';
import '@/styles/components/classScreen.scss';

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

/** The class page: four chapters, a lens on "my character" and a reader. */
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
  const { rootRef, searchRef, ...screen } = useClassScreen({
    view,
    sheets,
    edit,
    choice,
    syncHash: !overlaid,
    replaceHistory: compact,
    onOpenOrders,
    onOpenRelation,
  });
  const { chapter, chapters, open, go } = screen;
  const { name } = view.header;

  const back = (
    <>
      <ArrowLeftIcon />
      <span className={handles.csBackLabel}>Classes</span>
    </>
  );

  const links = (className: string, long: boolean) =>
    chapters.map((c) => (
      <a
        key={c.id}
        href={`#${c.id}`}
        className={className}
        aria-current={c.id === chapter ? 'page' : undefined}
        onClick={(event) => {
          event.preventDefault();
          go(c.id);
        }}
      >
        <b>{c.label}</b>
        {long && <small>{c.question}</small>}
      </a>
    ));

  const modifiers = [
    compact && 'compact',
    // The app's menu button floats over the top left corner.
    !compact && !overlaid && 'inset',
    open && screen.byKey.has(open) && 'reading',
  ]
    .filter(Boolean)
    .map((m) => ` ${applyModifiers(handles.cs, m as string)}`)
    .join('');

  return (
    <div ref={rootRef} className={`${handles.cs}${modifiers}`}>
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
            placeholder="Buscar habilidade, efeito ou palavra-chave"
            shortcut="/"
          />
        </div>
      </div>

      <div className={handles.csLensBar}>
        <Lens screen={screen} compact />
      </div>

      <div className={handles.csShell}>
        <aside className={handles.csRail}>
          <nav className={handles.csRailNav} aria-label="Capítulos da classe">
            <div>
              <b className={handles.csRailName}>{name}</b>
              <p>Capítulos desta classe</p>
            </div>
            {links(handles.csRailLink, true)}
          </nav>
          <Lens screen={screen} />
        </aside>

        <div className={handles.csMain}>
          {strip?.(() => go('arquetipos'))}
          {chapter === 'classe' && (
            <Cover
              screen={screen}
              meta={meta}
              about={about}
              candidate={candidate}
            />
          )}
          {chapter === 'niveis' && <Levels screen={screen} />}
          {chapter === 'arquetipos' && <Archetypes screen={screen} />}
          {chapter === 'repertorio' && <Repertoire screen={screen} />}
          {chapter === 'pendencias' && <Pendings screen={screen} />}
        </div>
      </div>

      <nav className={handles.csBottom} aria-label="Capítulos da classe">
        {links(handles.csBottomLink, false)}
      </nav>

      {open && screen.byKey.has(open) && (
        <>
          <div
            className={handles.csScrim}
            onClick={screen.closeReader}
            aria-hidden="true"
          />
          <Reader key={open} screen={screen} item={screen.byKey.get(open)!} />
        </>
      )}
      {screen.peek && (
        <SpellPeek slug={screen.peek} onClose={screen.closePeek} />
      )}
      {screen.toast && (
        <div className={handles.csToast} role="status">
          {screen.toast}
        </div>
      )}
    </div>
  );
};

export default ClassScreen;
