'use client';

import { useEffect, useRef } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { AlertIcon, InfoIcon } from '../../Icons';
import ItemButton from '../../ItemButton';
import Modal from '../../Modal';
import Skeleton, { SkeletonStatus } from '../../Skeleton';
import Columns from './Columns';
import Confirm from './Confirm';
import Items from './Items';
import Notice from './Notice';
import Report from './Report';
import Shops from './Shops';
import Summary from './Summary';
import Warnings from './Warnings';
import { selectable, warningGroupsOf } from './flow';
import {
  useImportModal,
  type ImportPhase,
  type ImportSection,
} from './useImportModal';
import ItemImportHandles from './handles';
import '@/styles/components/itemImport.scss';

interface IProps {
  onClose: () => void;
  // Depois de gravar: relê o catálogo.
  onApplied: () => void | Promise<void>;
  // Abre já com só esta loja marcada (o atalho de uma loja vazia).
  initialShop?: string;
  // "Abrir" na conclusão: fecha o modal e mostra a categoria no catálogo.
  onOpenCategory: (key: string) => void;
  // "Abrir construtor de colunas" numa categoria com colunas editadas no app.
  onEditCategory: (key: string) => void;
}

const STEPS = ['Lojas', 'Ler', 'Revisar', 'Confirmar', 'Aplicar'] as const;

const SECTIONS: { id: ImportSection; label: string }[] = [
  { id: 'summary', label: 'Resumo' },
  { id: 'items', label: 'Itens' },
  { id: 'columns', label: 'Colunas' },
  { id: 'warnings', label: 'Avisos' },
];

const stepOf = (phase: ImportPhase, failure: string | null): number => {
  if (phase === 'loading-shops' || phase === 'shops') return 0;
  if (phase === 'reading') return 1;
  if (phase === 'error') {
    return failure === 'partial' ? 4 : failure === 'read' ? 1 : 0;
  }
  if (phase === 'review') return 2;
  if (phase === 'confirm') return 3;
  return 4;
};

/**
 * Importação do fórum pelo app, em cinco passos: Lojas, Ler (a prévia, sem
 * gravar), Revisar (resumo, itens, colunas e avisos), Confirmar e Aplicar.
 */
const ImportModal = ({
  onClose,
  onApplied,
  initialShop,
  onOpenCategory,
  onEditCategory,
}: IProps) => {
  const handles = useCssHandles(ItemImportHandles);
  const imp = useImportModal(onApplied, initialShop);
  const { phase, preview, totals } = imp;
  const rootRef = useRef<HTMLDivElement>(null);

  // A fase troca o conteúdo e o botão focado some: leva o foco ao primário (ou
  // ao título) da nova fase, para ele não cair no body.
  useEffect(() => {
    const dialog = rootRef.current?.closest<HTMLElement>('[role="dialog"]');
    // Foco já no corpo da fase (não no ×, que a caixa focou ao abrir): fica.
    if (!dialog || rootRef.current?.contains(document.activeElement)) return;
    dialog
      .querySelector<HTMLElement>(
        '[data-autofocus]:not([disabled]):not([aria-disabled="true"])'
      )
      ?.focus();
  }, [phase]);

  const warnings = preview
    ? warningGroupsOf(preview.report, preview.warnings)
    : null;
  const withWarning = new Set(
    (preview?.warnings ?? []).flatMap((w) =>
      w.item ? [`${w.category ?? ''}:${w.item}`] : []
    )
  );
  const chosen = selectable(imp.shops).filter((s) =>
    imp.selected.includes(s.id)
  );

  const current = stepOf(phase, imp.failure?.kind ?? null);
  const steps = (
    <ol className={handles.itemImpSteps} aria-label="Passos">
      {STEPS.map((label, i) => (
        <li
          key={label}
          className={handles.itemImpStep}
          data-state={i < current ? 'done' : undefined}
          aria-current={i === current ? 'step' : undefined}
        >
          <b>{i + 1}</b>
          {label}
        </li>
      ))}
      <li className={handles.itemImpStepsMini} aria-hidden="true">
        {STEPS.map((label, i) => (
          <i key={label} data-on={i <= current ? '' : undefined} />
        ))}
      </li>
    </ol>
  );

  const nothing =
    !!totals &&
    totals.nothing &&
    (preview?.report.blockedShops.length ?? 0) === 0;
  const reviewing = phase === 'review' || phase === 'confirm';

  let body: React.ReactNode = null;
  let foot: React.ReactNode = null;
  let note: React.ReactNode = null;
  let title = 'Prévia da importação';

  if (phase === 'loading-shops') {
    title = 'Escolha as lojas';
    body = (
      <div className={handles.itemImpPad}>
        <SkeletonStatus>Carregando as lojas…</SkeletonStatus>
        {['Loja de Armas', 'Armaduras', 'Itens'].map((l) => (
          <div key={l} className={handles.itemImpSkRow}>
            <Skeleton>{l}</Skeleton>
          </div>
        ))}
      </div>
    );
    foot = <ItemButton onClick={onClose}>Cancelar</ItemButton>;
  } else if (phase === 'shops') {
    title = 'Escolha as lojas';
    body = (
      <Shops
        shops={imp.shops}
        topics={imp.topics}
        topicsError={imp.topicsError}
        linkError={imp.linkError}
        onRelink={imp.relink}
        onCreate={imp.createFromTopic}
        selected={imp.selected}
        onToggle={imp.toggle}
        onAll={imp.selectAll}
        onClear={imp.clearAll}
      />
    );
    note = chosen.length === 0 ? 'Marque uma loja para continuar.' : null;
    foot = (
      <>
        <ItemButton onClick={onClose}>Cancelar</ItemButton>
        <ItemButton
          variant="primary"
          disabled={chosen.length === 0}
          data-autofocus
          onClick={imp.startRead}
        >
          Ler prévia
        </ItemButton>
      </>
    );
  } else if (phase === 'reading') {
    title = 'Lendo as lojas…';
    body = (
      <div className={handles.itemImpPad}>
        <SkeletonStatus>
          Lendo {chosen.length === 1 ? 'a loja' : 'as lojas'} do fórum…
        </SkeletonStatus>
        <div>
          {[
            ...chosen.map((s) => ({ title: s.title, id: s.id })),
            { title: 'Efeitos de eventos', id: 't280' },
          ].map((s) => (
            <div key={s.id} className={handles.itemImpSkRow}>
              <span className={handles.itemImpSkName}>
                {s.title}
                <small>{s.id}</small>
              </span>
              <Skeleton>lendo a loja do fórum…</Skeleton>
            </div>
          ))}
        </div>
      </div>
    );
    foot = (
      <ItemButton onClick={onClose} data-autofocus>
        Cancelar
      </ItemButton>
    );
  } else if (phase === 'error' && imp.failure) {
    const { kind, message } = imp.failure;
    if (kind === 'partial') {
      title = 'A gravação parou no meio';
      body = (
        <div className={handles.itemImpPad}>
          <Notice tone="err" title="Parte foi gravada">
            <p>
              A gravação não terminou. O que já entrou fica no catálogo; ler de
              novo mostra só o que falta.
            </p>
            {message && (
              <ul>
                <li>Detalhe: {message}</li>
              </ul>
            )}
          </Notice>
        </div>
      );
      foot = (
        <>
          <ItemButton onClick={onClose}>Fechar</ItemButton>
          <ItemButton variant="primary" data-autofocus onClick={imp.reread}>
            Ler de novo
          </ItemButton>
        </>
      );
    } else if (kind === 'read') {
      title = 'Não foi possível ler a prévia';
      body = (
        <div className={handles.itemImpPad}>
          <Notice tone="err" title="Falha ao ler o fórum">
            <p>{message} Nada foi gravado.</p>
          </Notice>
        </div>
      );
      foot = (
        <>
          <ItemButton onClick={imp.backToShops}>Voltar às lojas</ItemButton>
          <ItemButton variant="primary" data-autofocus onClick={imp.reread}>
            Tentar de novo
          </ItemButton>
        </>
      );
    } else {
      title = 'Não foi possível carregar as lojas';
      body = (
        <div className={handles.itemImpPad}>
          <Notice tone="err" title="Falha ao carregar">
            <p>{message}</p>
          </Notice>
        </div>
      );
      foot = (
        <>
          <ItemButton onClick={onClose}>Cancelar</ItemButton>
          <ItemButton variant="primary" data-autofocus onClick={imp.retryShops}>
            Tentar de novo
          </ItemButton>
        </>
      );
    }
  } else if (phase === 'applying') {
    title = 'Aplicando';
    body = (
      <div className={handles.itemImpApplying} role="status" aria-live="polite">
        <h4 tabIndex={-1} data-autofocus>
          Gravando no catálogo…
        </h4>
        <div className={handles.itemImpIndet} aria-hidden="true">
          <i />
        </div>
      </div>
    );
    foot = <ItemButton onClick={onClose}>Fechar</ItemButton>;
  } else if (phase === 'done' && imp.applied) {
    title = 'Importação aplicada';
    body = <Report applied={imp.applied} onOpenCategory={onOpenCategory} />;
    foot = (
      <ItemButton variant="primary" data-autofocus onClick={onClose}>
        Voltar ao catálogo
      </ItemButton>
    );
  } else if (reviewing && preview && totals && warnings) {
    if (nothing) {
      body = (
        <div className={handles.itemImpPad}>
          <div className={handles.itemImpEmptyState}>
            <InfoIcon aria-hidden="true" />
            <h4>Tudo em dia</h4>
            <p>
              Nada mudou no fórum desde a última importação das lojas marcadas.
              Não há o que aplicar.
            </p>
            <ItemButton onClick={imp.backToShops}>
              Escolher outras lojas
            </ItemButton>
          </div>
        </div>
      );
      foot = (
        <ItemButton variant="primary" data-autofocus onClick={onClose}>
          Fechar
        </ItemButton>
      );
    } else {
      const counts: Record<ImportSection, number | null> = {
        summary: null,
        items: totals.toApply,
        columns: preview.report.columns.length,
        warnings: warnings.total,
      };
      body = (
        <div className={handles.itemImpRev}>
          <nav className={handles.itemImpRevNav} aria-label="Seções da revisão">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-current={imp.section === s.id ? 'true' : undefined}
                onClick={() => imp.setSection(s.id)}
              >
                <span>
                  {s.label}
                  {s.id === 'warnings' && warnings.total > 0 && (
                    <span
                      className={handles.itemImpRevDot}
                      aria-hidden="true"
                    />
                  )}
                </span>
                {counts[s.id] !== null && (
                  <b className={handles.itemImpRevCount}>{counts[s.id]}</b>
                )}
              </button>
            ))}
          </nav>
          <div className={handles.itemImpRevBody}>
            {imp.section === 'summary' && (
              <Summary
                preview={preview}
                totals={totals}
                rows={imp.rows}
                banner={imp.banner}
                warningCount={warnings.total}
                filter={imp.filter}
                onTile={(f) => {
                  imp.setFilter(f);
                  imp.setSection('items');
                }}
                onWarnings={() => imp.setSection('warnings')}
                onReread={imp.reread}
                onBackToShops={imp.backToShops}
              />
            )}
            {imp.section === 'items' && (
              <Items
                groups={imp.groups}
                filter={imp.filter}
                showUnchanged={imp.showUnchanged}
                unchangedCount={imp.counts.unchanged}
                withWarning={withWarning}
                columns={preview.report.columns}
                onShowUnchanged={imp.setShowUnchanged}
                onClearFilter={() => imp.setFilter('all')}
              />
            )}
            {imp.section === 'columns' && (
              <Columns
                columns={preview.report.columns}
                onOpenBuilder={onEditCategory}
              />
            )}
            {imp.section === 'warnings' && <Warnings groups={warnings} />}
          </div>
        </div>
      );
      note =
        totals.protected > 0
          ? `${plural(totals.protected, 'registro tem', 'registros têm')} campo protegido e ${totals.protected === 1 ? 'fica' : 'ficam'} como está.`
          : null;
      foot = (
        <>
          <ItemButton onClick={onClose}>Cancelar</ItemButton>
          <ItemButton
            variant="primary"
            disabled={totals.toApply === 0 && totals.columnWrites === 0}
            data-autofocus
            onClick={imp.openConfirm}
          >
            Continuar
          </ItemButton>
        </>
      );
    }
  }

  const done = phase === 'done';
  return (
    <Modal
      isOpen
      onClose={onClose}
      variant="sheet"
      eyebrow="Importar do fórum"
      title={title}
    >
      <div className={handles.itemImp} ref={rootRef}>
        {!done && steps}
        {body}
      </div>
      <div className={handles.itemImpFoot}>
        {imp.error ? (
          <span className={handles.itemImpFootError} role="alert">
            <AlertIcon aria-hidden="true" />
            {imp.error}
          </span>
        ) : (
          <span className={handles.itemImpFootGrow}>
            {note && <span className={handles.itemImpFootNote}>{note}</span>}
          </span>
        )}
        {foot}
      </div>
      {phase === 'confirm' && preview && totals && (
        <Confirm
          report={preview.report}
          totals={totals}
          ack={imp.ack}
          onAck={imp.setAck}
          onBack={imp.closeConfirm}
          onApply={imp.apply}
        />
      )}
    </Modal>
  );
};

export default ImportModal;
