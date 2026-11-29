'use client';

import { Fragment, type MouseEvent } from 'react';
import { BAND_LABELS } from '@/lib/questionView';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IBoardGroup } from '../useQuestionBoard';
import QuestionSideNavHandles from './handles';

interface IProps {
  groups: IBoardGroup[];
  currentAnchor: string | null;
  onGoTo: (anchor: string) => void;
}

/** Menu lateral por faixa e seção (no celular vira uma faixa de chips que rola). */
const SideNav = ({ groups, currentAnchor, onGoTo }: IProps) => {
  const handles = useCssHandles(QuestionSideNavHandles);

  const link = (
    anchor: string,
    label: string,
    count: number,
    variant: 'band' | 'sub'
  ) => (
    <a
      key={anchor}
      href={`#${anchor}`}
      className={`${handles.questionSideLink} ${applyModifiers(
        handles.questionSideLink,
        variant
      )}${
        currentAnchor === anchor
          ? ` ${applyModifiers(handles.questionSideLink, 'current')}`
          : ''
      }`}
      aria-current={currentAnchor === anchor ? 'location' : undefined}
      onClick={(event: MouseEvent) => {
        event.preventDefault();
        onGoTo(anchor);
      }}
    >
      <span>{label}</span>
      <span className={handles.questionSideCount}>{count}</span>
    </a>
  );

  const narrator = groups.filter((g) => g.band !== 'project');
  const project = groups.find((g) => g.band === 'project');

  return (
    <nav className={handles.questionSideNav} aria-label="Seções">
      {narrator.length > 0 && (
        <div className={handles.questionSideGroup}>Narrador</div>
      )}
      {narrator.map((group) => (
        <Fragment key={group.anchor}>
          {link(
            group.anchor,
            BAND_LABELS[group.band].name,
            group.count,
            'band'
          )}
          {group.sections.map((section) =>
            link(section.anchor, section.title, section.items.length, 'sub')
          )}
        </Fragment>
      ))}
      {project && (
        <>
          <div className={handles.questionSideGroup}>Projeto</div>
          {link(
            project.anchor,
            BAND_LABELS.project.name,
            project.count,
            'band'
          )}
          {project.sections.map((section) =>
            link(section.anchor, section.title, section.items.length, 'sub')
          )}
        </>
      )}
    </nav>
  );
};

export default SideNav;
