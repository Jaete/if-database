'use client';

import { useId } from 'react';
import type { IRaceDocIssue } from '@/lib/raceDoc/types';
import { plural } from '@/lib/plural';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon, CheckIcon, ChevronRightIcon } from '../../Icons';
import Pill from '../Pill';
import RaceDocIssuesHandles from './handles';

interface IProps {
  issues: IRaceDocIssue[];
  /** Scrolls the preview to the issue's place. */
  onJump: (target: 'page' | 'images') => void;
}

// Where an issue has no place in the rendered page.
const NO_JUMP = new Set(['Documento', 'Esquema']);

/** The server's errors (block creation) and warnings (do not), by line. */
const Issues = ({ issues, onJump }: IProps) => {
  const handles = useCssHandles(RaceDocIssuesHandles);
  const titleId = useId();
  const errors = issues.filter((issue) => issue.level === 'error');
  const warnings = issues.filter((issue) => issue.level === 'warning');

  const group = (
    list: IRaceDocIssue[],
    tone: 'err' | 'warn',
    title: string,
    hint: string
  ) =>
    list.length > 0 && (
      <div
        className={`${handles.raceDocIssGroup} ${applyModifiers(handles.raceDocIssGroup, tone)}`}
      >
        <h3>
          <AlertIcon />
          {title} <small>{hint}</small>
        </h3>
        <ul className={handles.raceDocIssList}>
          {list.map((issue, index) => (
            <li
              key={`${issue.where}-${issue.line ?? ''}-${index}`}
              className={handles.raceDocIssItem}
            >
              <div className={handles.raceDocIssWhere}>
                <span>{issue.where}</span>
                {issue.line !== undefined && <span>linha {issue.line}</span>}
              </div>
              <p className={handles.raceDocIssText}>{issue.message}</p>
              {!NO_JUMP.has(issue.where) && (
                <button
                  type="button"
                  className={handles.raceDocLink}
                  onClick={() =>
                    onJump(
                      /imagem|imgur/i.test(issue.message) ? 'images' : 'page'
                    )
                  }
                >
                  Ver na prévia
                  <ChevronRightIcon />
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <section className={handles.raceDocPanel} aria-labelledby={titleId}>
      <div className={handles.raceDocPanelHead}>
        <h2 id={titleId}>Verificação</h2>
        <div className={handles.raceDocPanelCount}>
          {errors.length > 0 ? (
            <Pill tone="err">{plural(errors.length, 'erro', 'erros')}</Pill>
          ) : (
            <Pill tone="ok" icon={<CheckIcon />}>
              Sem erros
            </Pill>
          )}
          <Pill tone={warnings.length > 0 ? 'warn' : undefined}>
            {plural(warnings.length, 'aviso', 'avisos')}
          </Pill>
        </div>
      </div>
      <div className={handles.raceDocPanelBody}>
        {errors.length === 0 && (
          <p className={handles.raceDocAllClear}>
            <CheckIcon />
            <span>
              <b>Nada impede a criação.</b>
              {warnings.length > 0 && ' Os avisos abaixo só pedem um olhar.'}
            </span>
          </p>
        )}
        {group(errors, 'err', 'Erros', 'impedem a criação')}
        {group(warnings, 'warn', 'Avisos', 'não impedem')}
      </div>
    </section>
  );
};

export default Issues;
