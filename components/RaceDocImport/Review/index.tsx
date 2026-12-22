'use client';

import { useId } from 'react';
import type { IRaceConflict } from '@/services/raceDoc.service';
import type { IRaceReview, IReviewItem } from '@/lib/raceDoc/review';
import { plural } from '@/lib/plural';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ArrowDownIcon, ArrowUpIcon, ChevronRightIcon } from '../../Icons';
import RaceButton from '../../RaceButton';
import Notice from '../Notice';
import Pill from '../Pill';
import Index from './Index';
import Item, { STATE_LABEL } from './Item';
import Summary from './Summary';
import { useRaceReview } from './useRaceReview';
import RaceDocReviewHandles from './handles';

interface IProps {
  review: IRaceReview;
  conflict: IRaceConflict;
  /** Name and slug of the race the document describes. */
  name: string;
  slug: string;
  /** "Entendi" of a forum race turning into a 2.0 race. */
  confirmed: boolean;
  onConfirm: (value: boolean) => void;
  summaryOpen: boolean;
  onSummaryClose: () => void;
  onSummaryConfirm: () => void;
}

const date = (iso: string) => {
  const value = new Date(iso);
  return Number.isNaN(value.getTime())
    ? ''
    : value.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};

/** Short text for an unchanged line in the collapsed list. */
const brief = (item: IReviewItem) => {
  const v = item.next ?? item.current;
  if (v === undefined) return '';
  if (typeof v === 'string') return v.length > 90 ? `${v.slice(0, 90)}…` : v;
  if (Array.isArray(v)) return v.join(', ');
  return plural(v.rows.length, 'linha', 'linhas');
};

/**
 * Read-only review of a full replacement: what the document takes over from
 * the current race, line by line. The document always wins; the reader only
 * sees what is being replaced (and what blocks the write).
 */
const Review = ({
  review,
  conflict,
  name,
  slug,
  confirmed,
  onConfirm,
  summaryOpen,
  onSummaryClose,
  onSummaryConfirm,
}: IProps) => {
  const handles = useCssHandles(RaceDocReviewHandles);
  const titleId = useId();
  const state = useRaceReview(review);
  const { totals } = review;
  const diffs = totals.new + totals.changed + totals.removed;
  const forum = !conflict.managed;
  const orphans = conflict.affected;

  return (
    <section
      className={`${handles.raceDocPanel} ${handles.raceDocRv}${
        orphans.length > 0
          ? ` ${applyModifiers(handles.raceDocRv, 'block')}`
          : ''
      }`}
      aria-labelledby={titleId}
    >
      <div className={handles.raceDocPanelHead}>
        <h2 id={titleId}>Revisão da substituição</h2>
        <div className={handles.raceDocPanelCount}>
          <Pill tone="ok">{totals.new} novos</Pill>
          <Pill tone="acc">{totals.changed} alterados</Pill>
          <Pill tone="err">{totals.removed} removidos</Pill>
          <Pill tone="dash">{totals.same} iguais</Pill>
        </div>
      </div>

      <div className={handles.raceDocRvBody}>
        <div className={handles.raceDocRvWho}>
          <div className={handles.raceDocRvCard}>
            <small>Raça atual</small>
            <b>{conflict.name}</b>
            <span>
              {forum ? 'Importada do fórum' : 'Cadastro 2.0'}
              {date(conflict.updatedAt) &&
                ` · atualizada em ${date(conflict.updatedAt)}`}
            </span>
          </div>
          <span className={handles.raceDocRvArrow} aria-hidden="true">
            <ChevronRightIcon />
          </span>
          <div className={handles.raceDocRvCard}>
            <small>Documento</small>
            <b>{name}</b>
            <span>/races/{slug} · substitui tudo</span>
          </div>
        </div>

        <div className={handles.raceDocRvAlerts}>
          {orphans.length > 0 && (
            <Notice
              tone="err"
              title={`Gravação bloqueada: ${plural(orphans.length, 'ficha ficaria órfã', 'fichas ficariam órfãs')}`}
            >
              <p>
                Elas escolheram algo que o documento remove. Corrija as fichas
                ou devolva o item ao documento; depois gere a prévia de novo.
              </p>
              <ul className={handles.raceDocRvSheetList}>
                {orphans.map((sheet) => (
                  <li key={sheet.id}>
                    <b>{sheet.name}</b>
                    <small>
                      {sheet.relation === 'parent' ? 'Mestiço · ' : ''}
                      {sheet.reasons.join(' · ')}
                    </small>
                  </li>
                ))}
              </ul>
            </Notice>
          )}
          {forum && (
            <Notice tone="info" title="Esta raça veio do fórum">
              <p>
                Ao gravar, ela vira uma raça 2.0 e o fórum deixa de
                reimportá-la.
              </p>
              <label className={handles.raceDocRvConfirm}>
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => onConfirm(e.target.checked)}
                />
                <span>
                  Entendi: <b>{conflict.name} vira uma raça 2.0</b> e o fórum
                  não a reimporta mais.
                </span>
              </label>
            </Notice>
          )}
          {diffs === 0 && (
            <Notice tone="ok" title="Nada muda">
              <p>
                O documento é igual à raça atual. Dá para gravar mesmo assim
                (regrava e, numa raça do fórum, converte para 2.0).
              </p>
            </Notice>
          )}
        </div>

        <div className={handles.raceDocRvTools}>
          <div
            className={handles.raceDocRvFilter}
            role="group"
            aria-label="Itens mostrados"
          >
            <button
              type="button"
              aria-pressed={state.filter === 'diff'}
              onClick={() => state.setFilter('diff')}
            >
              Só diferenças
            </button>
            <button
              type="button"
              aria-pressed={state.filter === 'all'}
              onClick={() => state.setFilter('all')}
            >
              Tudo
            </button>
          </div>
          <div className={handles.raceDocRvNav}>
            <RaceButton
              small
              variant="ghost"
              icon={<ArrowUpIcon />}
              disabled={state.position <= 0}
              onClick={state.prev}
              aria-label="Item anterior"
            />
            <RaceButton
              small
              variant="ghost"
              icon={<ArrowDownIcon />}
              disabled={
                state.position < 0 || state.position >= state.visible.length - 1
              }
              onClick={state.next}
              aria-label="Próximo item"
            />
            <span className={handles.raceDocRvPos} aria-live="polite">
              {state.current ? (
                <>
                  <b>
                    {state.position + 1} de {state.visible.length}
                  </b>{' '}
                  · {state.current.label}
                </>
              ) : (
                'Nenhum item para percorrer'
              )}
            </span>
          </div>
          <p className={handles.raceDocRvKeys}>
            <kbd className={handles.raceDocRvKbd}>↑</kbd>
            <kbd className={handles.raceDocRvKbd}>↓</kbd> ou{' '}
            <kbd className={handles.raceDocRvKbd}>J</kbd>
            <kbd className={handles.raceDocRvKbd}>K</kbd> percorrem
          </p>
        </div>

        <div className={handles.raceDocRvGrid} id={state.rootId}>
          <Index
            groups={review.groups}
            activeId={state.activeGroup}
            onJump={state.jumpGroup}
          />
          <div className={handles.raceDocRvList}>
            {review.groups.map((group) => {
              const shown = group.items.filter(state.isShown);
              const hidden = group.items.filter((i) => !state.isShown(i));
              const headId = `${titleId}-${group.id}`;
              return (
                <section
                  key={group.id}
                  data-rv-group={group.id}
                  className={handles.raceDocRvGroup}
                  aria-labelledby={headId}
                >
                  <div className={handles.raceDocRvGroupHead}>
                    <h3 id={headId}>{group.label}</h3>
                  </div>
                  {shown.length > 0 && (
                    <div
                      className={handles.raceDocRvColHead}
                      aria-hidden="true"
                    >
                      <span>Atual</span>
                      <span>Documento</span>
                    </div>
                  )}
                  <div className={handles.raceDocRvItems}>
                    {shown.map((item) => (
                      <Item
                        key={item.id}
                        item={item}
                        current={state.current?.id === item.id}
                        compact={state.compact}
                        open={!state.compact || state.isOpen(item.id)}
                        full={state.isFull(item.id)}
                        onToggleOpen={() => state.toggleOpen(item.id)}
                        onToggleFull={() => state.toggleFull(item.id)}
                        onFocusRow={() => state.focusRow(item.id)}
                        onKeyDown={state.onKeyDown}
                      />
                    ))}
                  </div>
                  {hidden.length > 0 && (
                    <details className={handles.raceDocRvSame}>
                      <summary>
                        {plural(
                          hidden.length,
                          'igual nos dois lados',
                          'iguais nos dois lados'
                        )}
                      </summary>
                      <ul>
                        {hidden.map((item) => (
                          <li key={item.id}>
                            <b>{item.label}</b>
                            <span>{brief(item)}</span>
                            <span className={handles.raceDocSr}>
                              {STATE_LABEL.same}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      </div>

      <Summary
        isOpen={summaryOpen}
        review={review}
        name={conflict.name}
        forum={forum}
        untouched={diffs === 0}
        onClose={onSummaryClose}
        onConfirm={onSummaryConfirm}
      />
    </section>
  );
};

export default Review;
