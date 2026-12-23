'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  BUILDER_PARTS,
  hasBothOrigins,
  isBloodReady,
  type TBuilderPart,
} from '@/lib/hybrid/builder';
import { hybridSpeed } from '@/lib/hybrid/sheet';
import LevelUpButton from '@/components/LevelUpButton';
import Spinner from '@/components/Spinner';
import LevelUpViewHandles from '../../LevelUpView/handles';
import AttributesPart from './AttributesPart';
import BloodPart from './BloodPart';
import RaceCrest from '@/components/RaceCrest';
import Facts from './Facts';
import { originName, speedText } from './format';
import GrantsPart from './GrantsPart';
import HeritagePart from './HeritagePart';
import Note from './Note';
import OriginsPart from './OriginsPart';
import Pips from './Pips';
import SummaryPart from './SummaryPart';
import HybridBuilderHandles from './handles';
import type { IHybridBuilderAdapter } from './adapter';
import { useHybridBuilder, type THybridBuilder } from './useHybridBuilder';
import '@/styles/components/creationHybrid.scss';

/** What the sheet review puts around the same five parts, minus attributes. */
export interface IBuilderReview {
  /** Parts changed since the layer opened; they fill the trail's diamonds. */
  changed: Partial<Record<TBuilderPart, boolean>>;
  tray: (builder: THybridBuilder) => ReactNode;
  /** Instead of the parts, while they cannot be shown. */
  wait: (builder: THybridBuilder) => ReactNode;
  originsNote?: ReactNode;
  summaryExtra?: (builder: THybridBuilder) => ReactNode;
}

interface IProps {
  adapter: IHybridBuilderAdapter;
  part: TBuilderPart;
  onPart: (part: TBuilderPart) => void;
  review?: IBuilderReview;
}

const count = (n: number, one: string, many: string) =>
  n > 0 && `${n} ${n > 1 ? many : one}`;

/**
 * The mixed race put together in place, in five parts, with the
 * sheet so far beside it (a bottom sheet on the phone).
 */
const HybridBuilder = ({ adapter, part, onPart, review }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(HybridBuilderHandles);
  const builder = useHybridBuilder(adapter, part);
  const { result, notes, done, slots, say, failed } = builder;
  const [open, setOpen] = useState(false);
  const paneRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const shown = useRef(part);

  useEffect(() => {
    if (shown.current === part) return;
    shown.current = part;
    paneRef.current?.scrollTo({ top: 0 });
    paneRef.current?.focus({ preventScroll: true });
  }, [part]);

  const closeSheet = () => {
    setOpen(false);
    barRef.current?.focus();
  };

  // Capture: Escape closes the sheet, not the whole creation.
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeSheet();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open]);

  if (!result || !done) {
    if (review) {
      return (
        <>
          {review.wait(builder)}
          {review.tray(builder)}
        </>
      );
    }
    return (
      <div className={`${lu.luContent} ${lu.luContent}--single`}>
        <div className={lu.luPane}>
          <div className={lu.luNote}>
            {failed ? (
              <>
                <p role="alert">Não foi possível carregar a herança híbrida.</p>
                <LevelUpButton onClick={builder.retry}>
                  Tentar de novo
                </LevelUpButton>
              </>
            ) : (
              <Spinner>Carregando a herança híbrida…</Spinner>
            )}
          </div>
        </div>
      </div>
    );
  }

  const need = (message: string, to: TBuilderPart) => (
    <div className={handles.crMixNeed}>
      <Note level="incomplete">{message}</Note>
      <LevelUpButton onClick={() => onPart(to)}>
        Ir para {BUILDER_PARTS.find((p) => p.id === to)?.label}
      </LevelUpButton>
    </div>
  );
  const head = (title: string, text: string) => (
    <div className={lu.luPaneHead}>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );

  const renderPart = () => {
    const two = result.origins.length === 2;
    const blood = result.origins.some((o) => o.dominant);
    switch (part) {
      case 'origens':
        return (
          <>
            {review?.originsNote}
            <OriginsPart builder={builder} />
          </>
        );
      case 'sangue':
        return two ? (
          <BloodPart builder={builder} result={result} />
        ) : (
          <>
            {head('Sangue Forte', 'A raça dominante do seu Mestiço.')}
            {need('Escolha as duas raças de origem primeiro.', 'origens')}
          </>
        );
      case 'heranca':
        return two && blood ? (
          <HeritagePart builder={builder} result={result} />
        ) : (
          <>
            {head(
              'Herança Híbrida',
              `Até ${result.points} pontos em habilidades das suas duas origens.`
            )}
            {two
              ? need('Escolha o Sangue Forte primeiro.', 'sangue')
              : need('Escolha as duas raças de origem primeiro.', 'origens')}
          </>
        );
      case 'concessoes':
        return <GrantsPart builder={builder} result={result} />;
      case 'atributos':
        return isBloodReady(result) ? (
          <AttributesPart builder={builder} result={result} />
        ) : (
          <>
            {head('Atributos da raça', 'Um ponto de cada origem e um livre.')}
            {need(
              'Escolha origens, sub-raças e Sangue Forte primeiro.',
              hasBothOrigins(result) ? 'sangue' : 'origens'
            )}
          </>
        );
      default:
        return (
          <>
            <SummaryPart builder={builder} result={result} onPart={onPart} />
            {review?.summaryExtra?.(builder)}
          </>
        );
    }
  };

  const summary = part === 'resumo';
  const single = summary || !!review;
  const parts = BUILDER_PARTS.filter(
    (p) =>
      (!review || p.id !== 'atributos') &&
      (builder.staff || p.id !== 'concessoes')
  );
  const filled = review ? review.changed : done;
  const of = (level: string) => notes.filter((n) => n.level === level).length;
  const pending = [
    count(of('block'), 'bloqueio', 'bloqueios'),
    of('incomplete') > 0 &&
      `${of('incomplete') > 1 ? 'faltam' : 'falta'} ${of('incomplete')}`,
    count(of('warning'), 'aviso', 'avisos'),
    count(of('review'), 'revisão', 'revisões'),
  ]
    .filter(Boolean)
    .join(', ');
  const speed = speedText(
    hybridSpeed(result, builder.book!.rows, builder.staffSpeed)
  );
  const spent = `${result.spent} de ${result.points}`;

  const content = (
    <div
      className={`${lu.luContent}${single ? ` ${lu.luContent}--single` : ''} ${handles.crMix}`}
    >
      <div
        ref={paneRef}
        tabIndex={-1}
        className={`${lu.luPane} ${handles.crMixPane}`}
      >
        <ol className={handles.crMixTrail} aria-label="Partes da montagem">
          {parts.map((p) => (
            <li
              key={p.id}
              className={`${handles.crMixTrailStep}${
                filled[p.id]
                  ? ` ${applyModifiers(handles.crMixTrailStep, 'past')}`
                  : ''
              }`}
            >
              <button
                type="button"
                aria-current={p.id === part ? 'step' : undefined}
                onClick={() => onPart(p.id)}
              >
                <i className={handles.crMixTrailMark} aria-hidden="true" />
                {p.label}
                {review?.changed[p.id] && (
                  <span className={handles.crMixHidden}> mudou</span>
                )}
              </button>
            </li>
          ))}
        </ol>
        <p className={handles.crMixSay} role="status">
          {say}
        </p>
        {renderPart()}
      </div>
      {!single && (
        <>
          {open && (
            <button
              type="button"
              className={handles.crMixVeil}
              aria-label="Fechar"
              onClick={closeSheet}
            />
          )}
          <aside
            className={`${handles.crMixSide}${
              open ? ` ${applyModifiers(handles.crMixSide, 'open')}` : ''
            }`}
            aria-label="Seu Mestiço até aqui"
          >
            <button
              ref={closeRef}
              type="button"
              className={handles.crMixSideClose}
              onClick={closeSheet}
            >
              Fechar
            </button>
            <h3 className={handles.crMixSideTitle}>Seu Mestiço até aqui</h3>
            <div className={handles.crMixCrestNames}>
              <RaceCrest
                marks={slots.map((slug) => {
                  const o = result.origins.find((x) => x.race.slug === slug);
                  return o && { ...o.race, dominant: o.dominant };
                })}
              />
              <p>
                {result.origins.map((o) => (
                  <span key={o.race.slug}>
                    <b>{originName(o)}</b>
                    {o.dominant ? 'Sangue Forte' : o.race.name}
                  </span>
                ))}
                {result.origins.length === 0 && 'Nenhuma origem escolhida'}
              </p>
            </div>
            <p className={handles.crMixSpent}>
              <Pips on={result.spent} total={result.points} large />
              <span>{spent} pontos de herança</span>
            </p>
            <Facts builder={builder} result={result} />
            {notes.length > 0 && (
              <div className={handles.crMixNotes}>
                {notes.map((n) => (
                  <Note key={n.text} level={n.level}>
                    {n.text}
                  </Note>
                ))}
              </div>
            )}
          </aside>
          <button
            ref={barRef}
            type="button"
            className={handles.crMixBar}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Pips on={result.spent} total={result.points} />
            <span className={handles.crMixBarText}>
              {spent} · {pending || speed || 'tudo certo'}
            </span>
            <span className={handles.crMixBarAction}>Ver ficha</span>
          </button>
        </>
      )}
    </div>
  );

  return review ? (
    <>
      {content}
      {review.tray(builder)}
    </>
  ) : (
    content
  );
};

export default HybridBuilder;
