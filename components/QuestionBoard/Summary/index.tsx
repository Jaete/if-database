'use client';

import { useState, useSyncExternalStore } from 'react';
import type { QuestionKind } from '@/db/questions/question';
import {
  BAND_LABELS,
  BOARD_BANDS,
  KINDS,
  KIND_LABELS,
  type BoardBand,
} from '@/lib/questionView';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ChevronDownIcon } from '../../Icons';
import type { IBoardBar } from '../useQuestionBoard';
import QuestionSummaryHandles from './handles';

interface IProps {
  band: BoardBand | null;
  kind: QuestionKind | null;
  bandCounts: Record<BoardBand, number>;
  kindCounts: Record<QuestionKind, number>;
  bars: IBoardBar[];
  onBand: (band: BoardBand) => void;
  onKind: (kind: QuestionKind) => void;
  onGoTo: (anchor: string) => void;
}

// Mesmo corte do `@include mobile`.
const MOBILE_QUERY = '(max-width: 749px)';
const subscribeMobile = (notify: () => void) => {
  const media = window.matchMedia(MOBILE_QUERY);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};
const isMobile = () => window.matchMedia(MOBILE_QUERY).matches;
const isMobileOnServer = () => false;

/** Panorama recolhível: faixas, tipos e barras por seção. Aberto no desktop, fechado no celular, até a pessoa mexer. */
const Summary = ({
  band,
  kind,
  bandCounts,
  kindCounts,
  bars,
  onBand,
  onKind,
  onGoTo,
}: IProps) => {
  const handles = useCssHandles(QuestionSummaryHandles);
  const mobile = useSyncExternalStore(
    subscribeMobile,
    isMobile,
    isMobileOnServer
  );
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? !mobile;
  const narratorBars = bars.filter((bar) => bar.group === 'narrator');
  const projectBars = bars.filter((bar) => bar.group === 'project');

  const renderBars = (label: string, list: IBoardBar[]) =>
    list.length > 0 && (
      <>
        <div className={handles.questionBarsGroup}>{label}</div>
        {list.map((bar) => (
          <button
            key={bar.key}
            type="button"
            className={handles.questionBar}
            aria-label={`${bar.title}: ${bar.total} (${bar.counts.decide} decidir, ${bar.counts.missingText} falta texto, ${bar.counts.verify} conferir)`}
            onClick={() => onGoTo(bar.anchor)}
          >
            <span className={handles.questionBarName}>{bar.title}</span>
            <span className={handles.questionBarTrack} aria-hidden="true">
              {KINDS.filter((k) => bar.counts[k] > 0).map((k) => (
                <i
                  key={k}
                  className={`${handles.questionBarSeg} ${applyModifiers(
                    handles.questionBarSeg,
                    k
                  )}`}
                  style={{ flex: bar.counts[k] }}
                  title={`${KIND_LABELS[k].name}: ${bar.counts[k]}`}
                />
              ))}
            </span>
            <span className={handles.questionBarNum}>{bar.total}</span>
          </button>
        ))}
      </>
    );

  return (
    <details className={handles.questionSummary} open={open}>
      <summary
        className={handles.questionSummaryToggle}
        // O estado é nosso: o clique (ou Enter/Espaço, que também o geram) só
        // alterna `chosen`; nada de reagir ao evento assíncrono `toggle`.
        onClick={(event) => {
          event.preventDefault();
          setChosen(!open);
        }}
      >
        <h2 className={handles.questionSummaryTitle}>Panorama</h2>
        <span className={handles.questionSummaryHelp}>
          Por faixa de nível, tipo de dúvida e classe
        </span>
        <ChevronDownIcon className={handles.questionSummaryChevron} />
      </summary>
      <div className={handles.questionSummaryBody}>
        <div className={handles.questionBands} role="group" aria-label="Faixa">
          {BOARD_BANDS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={band === value}
              className={`${handles.questionBand}${
                value === 'above10' || value === 'noLevel'
                  ? ` ${applyModifiers(handles.questionBand, 'muted')}`
                  : ''
              }${
                value === 'project'
                  ? ` ${applyModifiers(handles.questionBand, 'project')}`
                  : ''
              }`}
              onClick={() => onBand(value)}
            >
              <span className={handles.questionBandCount}>
                {bandCounts[value]}
              </span>
              <span>
                <span className={handles.questionBandName}>
                  {BAND_LABELS[value].name}
                </span>
                <span className={handles.questionBandSub}>
                  {BAND_LABELS[value].sub}
                </span>
              </span>
            </button>
          ))}
        </div>
        <div className={handles.questionSummaryGrid}>
          <div className={handles.questionSummaryPanel}>
            <h3 className={handles.questionSummaryPanelTitle}>
              Por tipo de dúvida
            </h3>
            <div
              className={handles.questionKinds}
              role="group"
              aria-label="Tipo"
            >
              {KINDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={kind === value}
                  className={handles.questionKind}
                  onClick={() => onKind(value)}
                >
                  <i
                    className={`${handles.questionKindSwatch} ${applyModifiers(
                      handles.questionKindSwatch,
                      value
                    )}`}
                    aria-hidden="true"
                  />
                  <span>
                    <span className={handles.questionKindName}>
                      {KIND_LABELS[value].name}
                    </span>
                    <span className={handles.questionKindSub}>
                      {KIND_LABELS[value].sub}
                    </span>
                  </span>
                  <span className={handles.questionKindCount}>
                    {kindCounts[value]}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className={handles.questionSummaryPanel}>
            <h3 className={handles.questionSummaryPanelTitle}>
              Por classe, no filtro atual
            </h3>
            <div className={handles.questionBars}>
              {renderBars('Narrador', narratorBars)}
              {renderBars('Projeto', projectBars)}
              {bars.length === 0 && (
                <p className={handles.questionSummaryHint}>
                  Nada no filtro atual.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </details>
  );
};

export default Summary;
