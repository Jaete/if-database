'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { plural } from '@/lib/plural';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ArrowLeftIcon, LockIcon } from '../Icons';
import PageState from '../PageState';
import RaceButton from '../RaceButton';
import RaceData from '../RaceData';
import ArtProgress from './ArtProgress';
import Choices from './Choices';
import FileRow from './FileRow';
import Footer from './Footer';
import Issues from './Issues';
import Review from './Review';
import Source from './Source';
import Summary from './Summary';
import { useRaceDocImport, type TStep } from './useRaceDocImport';
import RaceDocImportHandles from './handles';
import '@/styles/components/raceDocImport.scss';

const STEPS: { id: TStep; label: string }[] = [
  { id: 'src', label: 'Documento' },
  { id: 'pv', label: 'Prévia' },
  { id: 'arts', label: 'Artes' },
];

// Races whose slug is held by a doc that went stale: ask for a new preview.
const STALE = new Set([
  'stale',
  'exists',
  'slug-mismatch',
  'not-found',
  'orphans',
  'needs-confirmation',
]);

const jumpTo = (id: string) => {
  const target = document.getElementById(id);
  if (!target) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({
    behavior: still ? 'auto' : 'smooth',
    block: 'center',
  });
  if (target.tabIndex < 0) target.tabIndex = -1;
  target.focus({ preventScroll: true });
};

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

interface IProps {
  /** Decidido no servidor, antes de qualquer dado ir para a página. */
  access?: 'ok' | 'anonymous' | 'denied';
}

/**
 * Importa uma raça de um documento em Markdown: documento, prévia (nada é
 * gravado) e, depois de confirmar, a conversão das artes externas.
 */
const RaceDocImport = ({ access = 'ok' }: IProps) => {
  const handles = useCssHandles(RaceDocImportHandles);
  const router = useRouter();
  const doc = useRaceDocImport();
  const { step, preview, source, queue } = doc;
  const index = STEPS.findIndex((s) => s.id === step);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const renderPreview = () => {
    if (!preview?.data || !source) return null;
    const { data, issues, conflict } = preview;
    const errors = issues.filter((i) => i.level === 'error').length;
    const warnings = issues.length - errors;
    const forum = !!conflict && !conflict.managed;
    const orphans = conflict?.affected.length ?? 0;
    const untouched =
      !!conflict &&
      conflict.review.totals.new +
        conflict.review.totals.changed +
        conflict.review.totals.removed ===
        0;
    const pending = [
      ...data.traits,
      ...(data.baseOnlyTraits ?? []),
      ...data.subraces.flatMap((s) => s.traits),
      ...(data.evolutions ?? []).flatMap((e) => e.traits),
    ].filter((t) => t.meta?.status === 'pending').length;
    const error = doc.applyError;

    let tone: 'ok' | 'warn' | 'err' = 'ok';
    let title: string;
    let detail: string | undefined;
    if (doc.saving) {
      title = 'Gravando a raça…';
      detail = 'Não feche a página. Em seguida começam as artes.';
    } else if (error) {
      tone = 'err';
      title = error.message;
      detail = STALE.has(error.reason)
        ? 'Gere a prévia de novo para ver o estado atual.'
        : 'Nada foi gravado.';
    } else if (errors > 0) {
      tone = 'err';
      title = `${plural(errors, 'erro impede', 'erros impedem')} a criação.`;
      detail = 'Corrija o documento e envie a versão nova; a prévia é refeita.';
    } else if (orphans > 0) {
      tone = 'err';
      title = `Gravação bloqueada: ${plural(orphans, 'ficha ficaria órfã', 'fichas ficariam órfãs')}.`;
      detail =
        'Corrija as fichas ou ajuste o documento e gere a prévia de novo; a lista está na revisão.';
    } else if (forum && !doc.confirmed) {
      tone = 'warn';
      title = 'Marque “Entendi” na caixa da raça do fórum.';
      detail = 'Ela vira uma raça 2.0 e o fórum deixa de reimportá-la.';
    } else {
      title = conflict
        ? untouched
          ? 'Nada muda; pode gravar mesmo assim.'
          : 'Pronta para substituir.'
        : 'Pronta para criar.';
      const notes = [
        warnings > 0 && plural(warnings, 'aviso', 'avisos'),
        pending > 0 &&
          plural(pending, 'escolha pendente', 'escolhas pendentes'),
      ].filter(Boolean);
      detail = notes.length ? `${notes.join(' e ')} não impedem.` : undefined;
    }

    // Independent of the message: a stale error must not unlock the button.
    const blocked = errors > 0 || orphans > 0 || (forum && !doc.confirmed);

    return (
      <>
        <div className={handles.raceDocPage}>
          <div className={handles.raceDocHead}>
            <h1>Prévia da importação</h1>
            <p>
              Confira o que foi lido. <b>Nada foi gravado ainda.</b>
            </p>
          </div>
          <FileRow
            name={source.name}
            meta={`${kb(source.size)} · ${plural(source.lines, 'linha', 'linhas')}`}
          >
            <RaceButton small onClick={doc.backToSource}>
              Enviar versão corrigida
            </RaceButton>
          </FileRow>
          <Summary data={data} images={preview.images} taken={!!conflict} />
          {conflict && (
            <Review
              review={conflict.review}
              conflict={conflict}
              name={data.name}
              slug={data.slug}
              confirmed={doc.confirmed}
              onConfirm={doc.setConfirmed}
              summaryOpen={summaryOpen}
              onSummaryClose={() => setSummaryOpen(false)}
              onSummaryConfirm={() => {
                setSummaryOpen(false);
                void doc.apply();
              }}
            />
          )}
          <div className={handles.raceDocCheck}>
            <Issues
              issues={issues}
              onJump={(target) =>
                jumpTo(
                  target === 'images' ? 'raceDocImages' : 'raceDocPreviewFrame'
                )
              }
            />
            <div className={handles.raceDocCheckSide}>
              <Choices data={data} />
            </div>
          </div>
          <section
            id="raceDocPreviewFrame"
            className={handles.raceDocPreviewFrame}
            aria-labelledby="raceDocPreviewTitle"
          >
            <div className={handles.raceDocPreviewBar}>
              <h2 id="raceDocPreviewTitle">Como a página vai ficar</h2>
              <p>
                Sem barra de admin nem lápis; as sub-raças abrem como na página.
              </p>
              <span>Prévia · nada gravado</span>
            </div>
            <RaceData race={data} preview />
          </section>
        </div>
        <Footer
          tone={tone}
          title={title}
          detail={detail}
          label={
            !conflict
              ? 'Criar raça'
              : untouched
                ? 'Nada muda; gravar mesmo assim'
                : 'Substituir raça'
          }
          replace={!!conflict}
          blocked={blocked}
          saving={doc.saving}
          onApply={conflict ? () => setSummaryOpen(true) : doc.apply}
          onSwap={doc.backToSource}
          onRedo={
            (error && STALE.has(error.reason)) || orphans > 0
              ? doc.retry
              : undefined
          }
        />
      </>
    );
  };

  if (access !== 'ok') {
    return (
      <div className={handles.raceDocImport}>
        <PageState
          icon={<LockIcon />}
          title={
            access === 'anonymous'
              ? 'Entre para importar raças'
              : 'Você não tem acesso a esta página'
          }
          text={
            access === 'anonymous'
              ? 'Importar documento é da staff do catálogo.'
              : 'Importar documento é da staff do catálogo. Se acha que deveria ter acesso, fale com um admin.'
          }
        >
          <RaceButton onClick={() => router.push('/races')}>
            Voltar às raças
          </RaceButton>
        </PageState>
      </div>
    );
  }

  return (
    <div className={handles.raceDocImport}>
      <header className={handles.raceDocBar}>
        <div className={handles.raceDocBarIn}>
          <Link href="/races" className={handles.raceDocBarBack}>
            <ArrowLeftIcon />
            Raças
          </Link>
          {step !== 'src' && (
            <span className={handles.raceDocBarTitle}>
              Importar raça de documento
            </span>
          )}
          <ol className={handles.raceDocSteps} aria-label="Etapas">
            {STEPS.map((item, i) => (
              <li
                key={item.id}
                className={
                  i < index
                    ? applyModifiers(handles.raceDocSteps, 'done')
                    : undefined
                }
                aria-current={i === index ? 'step' : undefined}
              >
                <i aria-hidden="true" />
                <span>
                  {i + 1} · {item.label}
                </span>
                {i < index && (
                  <span className={handles.raceDocSr}> (feito)</span>
                )}
              </li>
            ))}
          </ol>
        </div>
      </header>

      {step === 'src' && (
        <div className={handles.raceDocPage}>
          <Source
            state={doc.state}
            message={doc.message}
            problems={doc.problems}
            source={source}
            pasted={doc.pasted}
            onPaste={doc.setPasted}
            onFile={doc.readFile}
            onReadPasted={doc.readPasted}
            onRetry={doc.retry}
            onCancel={doc.cancel}
            onClear={doc.clearSource}
          />
        </div>
      )}

      {step === 'pv' && renderPreview()}

      {step === 'arts' && doc.result && preview?.data && (
        <div className={handles.raceDocPage}>
          <ArtProgress
            name={preview.data.name}
            result={doc.result}
            queue={queue}
            cover={
              queue.items.find((i) => i.where === 'race')?.stored ??
              preview.data.images[0]?.url
            }
            onOpen={doc.openRace}
          />
        </div>
      )}
    </div>
  );
};

export default RaceDocImport;
