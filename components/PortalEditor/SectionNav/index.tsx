'use client';

import type { KeyboardEvent } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import {
  PORTAL_GROUPS,
  PORTAL_SECTIONS,
  type PortalScreenId,
} from '../sections';
import { AlertIcon, HistoryIcon, UsersIcon } from '../../Icons';
import PortalEditorHandles from '../handles';
import SectionNavHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
  /** Índice lateral (desktop) ou o conteúdo da folha (celular). */
  variant: 'side' | 'sheet';
}

/** Índice das seções: grupos, contagem, ponto "diferente do publicado" e erros. */
const SectionNav = ({ editor, variant }: IProps) => {
  const handles = useCssHandles(SectionNavHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const content = editor.content!;

  // Setas sobem e descem pelo índice; Tab continua passando por todos.
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const links = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('button')
    );
    const index = links.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    const next = index + (event.key === 'ArrowDown' ? 1 : -1);
    links[(next + links.length) % links.length].focus();
  };

  const link = (
    id: PortalScreenId,
    name: string,
    options: {
      order?: number;
      icon?: React.ReactNode;
      count?: number;
      changed?: boolean;
      errors?: number;
    } = {}
  ) => (
    <button
      key={id}
      type="button"
      className={handles.portalEditorNavLink}
      aria-current={editor.screen === id ? 'page' : undefined}
      onClick={() => editor.selectScreen(id)}
    >
      <span className={handles.portalEditorNavOrder}>
        {options.icon ?? options.order ?? ''}
      </span>
      <span className={handles.portalEditorNavName}>{name}</span>
      <span className={handles.portalEditorNavMeta}>
        {options.changed && (
          <>
            <span className={handles.portalEditorNavDot} aria-hidden="true" />
            <span className={shared.portalEditorSrOnly}>alterada</span>
          </>
        )}
        {options.errors ? (
          <span className={handles.portalEditorNavBadge}>
            <AlertIcon />
            {options.errors}
            <span className={shared.portalEditorSrOnly}>
              {options.errors === 1 ? ' erro' : ' erros'}
            </span>
          </span>
        ) : (
          options.count !== undefined && (
            <span className={handles.portalEditorNavCount}>
              {options.count}
            </span>
          )
        )}
      </span>
    </button>
  );

  return (
    <nav
      className={handles.portalEditorNav}
      aria-label="Seções do portal"
      data-variant={variant}
      onKeyDown={handleKeyDown}
    >
      {PORTAL_GROUPS.map((group) => {
        const sections = PORTAL_SECTIONS.filter((s) => s.group === group.id);
        return (
          <div key={group.id} className={handles.portalEditorNavGroup}>
            <p className={handles.portalEditorNavGroupTitle}>
              <span>{group.name}</span>
              {group.id === 'home' && <span>ordem</span>}
            </p>
            {sections.map((section, index) =>
              link(section.id, section.name, {
                order: group.id === 'home' ? index + 1 : undefined,
                count: section.count?.(content),
                changed: editor.changedFromPublished.has(section.id),
                errors: editor.errorsBySection.get(section.id),
              })
            )}
          </div>
        );
      })}
      <div className={handles.portalEditorNavDivider} aria-hidden="true" />
      {link('historico', 'Histórico', {
        icon: <HistoryIcon />,
        count:
          editor.history.status === 'ready'
            ? editor.history.items.length
            : undefined,
      })}
      {editor.isOwner &&
        link('editores', 'Editores', {
          icon: <UsersIcon />,
          count:
            editor.editors.status === 'ready'
              ? editor.editors.owners.length + editor.editors.editors.length
              : undefined,
        })}
      <p className={handles.portalEditorNavLegend}>
        <span className={handles.portalEditorNavDot} aria-hidden="true" />{' '}
        diferente do publicado
      </p>
    </nav>
  );
};

export default SectionNav;
