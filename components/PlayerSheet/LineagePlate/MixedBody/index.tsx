'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import type { IPlayerLineage } from '@/db/citizens/citizen.d';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { REVIEW_PREFIX, type IHybridIssue } from '@/lib/hybrid/rules';
import HeritageTag from '../../../HeritageTag';
import { speedText } from '../../CreationView/HybridBuilder/format';
import { useHeritage } from '../../HeritageContext';
import HeritageWait from '../../HeritageWait';
import PointPips from '../../PointPips';
import MixedBodyHandles from './handles';

interface IProps {
  lineage: IPlayerLineage;
  /** `shortSize` of the plate. */
  size: string;
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

const issueText = (issue: IHybridIssue) =>
  issue.message.replace(REVIEW_PREFIX, '').trim();

/** The plate of a point-based mixed character: origins, numbers, warnings. */
const MixedBody = ({ lineage, size }: IProps) => {
  const handles = useCssHandles(MixedBodyHandles);
  const { heritage } = useHeritage();
  const [open, setOpen] = useState(false);

  const dominant = lineage.parents.find((p) => p.dominant);
  const own = !!heritage;
  const speed = speedText(lineage.speedModes ?? {});
  const unknown = dominant ? 'A staff confirma' : '—';
  // Blocks and missing steps are already in `lineage.issues`.
  const issues = (heritage?.issues ?? []).filter(
    (i) => i.level === 'warning' || i.level === 'review'
  );
  const warnings = issues.filter((i) => i.level === 'warning').length;
  const reviews = issues.length - warnings;

  const issueRow = (issue: IHybridIssue) => (
    <p className={handles.sheetMixIssue}>
      <HeritageTag tone={issue.level === 'review' ? 'review' : 'warning'}>
        {issue.level === 'review' ? 'Revisão do narrador' : 'Aviso'}
      </HeritageTag>
      <span>{issueText(issue)}</span>
    </p>
  );

  const fact = (label: string, children: ReactNode) => (
    <div className={handles.sheetLineageFact}>
      <dt className={handles.sheetLineageFactTerm}>{label}</dt>
      <dd className={handles.sheetLineageFactValue}>{children}</dd>
    </div>
  );

  return (
    <>
      <div className={handles.sheetLineageName}>Mestiço</div>

      <ul className={handles.sheetMixOrigins}>
        {lineage.parents.map((parent) => (
          <li key={parent.key} className={handles.sheetMixOrigin}>
            <i
              className={`${handles.sheetMixDiamond}${
                parent.dominant
                  ? ` ${applyModifiers(handles.sheetMixDiamond, 'on')}`
                  : ''
              }`}
              aria-hidden="true"
            />
            <span>
              <a
                href={`/embed/races/${parent.slug}`}
                target="_blank"
                rel="noreferrer"
              >
                {parent.label}
              </a>
              {parent.label !== parent.name
                ? ` · ${parent.name}`
                : parent.subrace && ` · ${parent.subrace.name}`}
            </span>
            {parent.dominant && (
              <HeritageTag tone="accent">Sangue Forte</HeritageTag>
            )}
            {parent.draconic && (
              <span className={handles.sheetMixElement}>
                <i
                  className={handles.sheetMixSwatch}
                  style={{ background: parent.draconic.color || undefined }}
                  aria-hidden="true"
                />
                {parent.draconic.element}, elemento dracônico
              </span>
            )}
          </li>
        ))}
        {lineage.parents.length < 2 && (
          <li className={handles.sheetMixOrigin}>
            <i className={handles.sheetMixDiamond} aria-hidden="true" />
            <em>
              {lineage.parents.length > 0 ? 'Segunda origem' : 'Origens'} a
              escolher
            </em>
          </li>
        )}
      </ul>

      <dl className={handles.sheetLineageFacts}>
        {fact('Tamanho', size === '—' ? unknown : size)}
        {fact(
          'Deslocamento',
          <>
            {speed ? (
              <span className={handles.sheetMixModes}>
                {speed.split(' · ').map((mode) => (
                  <span key={mode}>{mode}</span>
                ))}
              </span>
            ) : (
              unknown
            )}
            {heritage?.staffSpeed &&
              Object.keys(heritage.staffSpeed).length > 0 && (
                <small className={handles.sheetMixFactNote}>
                  Definido pela staff
                </small>
              )}
          </>
        )}
        {own &&
          fact(
            'Herança Híbrida',
            <>
              <PointPips filled={heritage.spent} total={heritage.points} />
              {heritage.spent} de {plural(heritage.points, 'ponto', 'pontos')}
            </>
          )}
      </dl>

      <HeritageWait />

      {issues.length === 1 && (
        <div className={handles.sheetMixIssues}>{issueRow(issues[0])}</div>
      )}
      {issues.length > 1 && (
        <div className={handles.sheetMixIssues}>
          <button
            type="button"
            className={handles.sheetMixIssuesToggle}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {warnings > 0 && (
              <HeritageTag tone="warning">
                {plural(warnings, 'aviso', 'avisos')}
              </HeritageTag>
            )}
            {reviews > 0 && (
              <HeritageTag tone="review">
                {plural(
                  reviews,
                  'item para o narrador',
                  'itens para o narrador'
                )}
              </HeritageTag>
            )}
            <span className={handles.sheetMixIssuesAction}>
              {open ? 'Recolher' : 'Ver'}
            </span>
          </button>
          {open && (
            <ul className={handles.sheetMixIssueList}>
              {issues.map((issue) => (
                <li key={issue.message}>{issueRow(issue)}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
};

export default MixedBody;
