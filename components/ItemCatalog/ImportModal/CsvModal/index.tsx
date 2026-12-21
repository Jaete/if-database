'use client';

import { useEffect, useRef } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { shopOf, type ICatalog } from '@/lib/itemCatalog';
import { AlertIcon, InfoIcon } from '../../../Icons';
import ItemButton from '../../../ItemButton';
import Modal from '../../../Modal';
import Skeleton, { SkeletonStatus } from '../../../Skeleton';
import ConfirmView, { type IConfirmNumber } from '../ConfirmView';
import CsvCategories from '../CsvCategories';
import CsvFile from '../CsvFile';
import CsvReview from '../CsvReview';
import CsvTarget from '../CsvTarget';
import Notice from '../Notice';
import Pill from '../Pill';
import { existingCount, singleRowOf, type CsvMode } from '../csvFlow';
import { useCsvImport, type CsvPhase } from '../useCsvImport';
import ItemImportHandles from '../handles';
import CsvModalHandles from './handles';
import '@/styles/components/itemImport.scss';
import '@/styles/components/itemImportCsv.scss';

interface IProps {
  mode: CsvMode;
  catalog: ICatalog;
  // A seção aberta no catálogo: já vem marcada para as categorias novas.
  initialShop?: string | null;
  // O atalho da categoria: já vem marcada, e dá para trocar.
  initialCategoryKey?: string | null;
  onClose: () => void;
  // Depois de gravar: relê o catálogo.
  onApplied: () => void | Promise<void>;
  // "Abrir" na conclusão: fecha o modal e mostra a categoria no catálogo.
  onOpenCategory: (key: string) => void;
}

const stepOf = (phase: CsvPhase): number => {
  if (phase === 'file') return 0;
  if (phase === 'target') return 1;
  if (phase === 'building' || phase === 'review') return 2;
  if (phase === 'confirm') return 3;
  return 4;
};

/**
 * Importação por planilha, em cinco passos: Arquivo, Categoria(s), Revisar
 * (a prévia, sem gravar), Confirmar e Aplicar.
 */
const CsvModal = ({
  mode: initialMode,
  catalog,
  initialShop = null,
  initialCategoryKey = null,
  onClose,
  onApplied,
  onOpenCategory,
}: IProps) => {
  const handles = useCssHandles(ItemImportHandles);
  const own = useCssHandles(CsvModalHandles);
  const imp = useCsvImport({
    mode: initialMode,
    categories: catalog.categories,
    shops: catalog.shops,
    initialShop,
    initialCategoryKey,
    onApplied,
  });
  const { phase, mode, preview, totals } = imp;
  const rootRef = useRef<HTMLDivElement>(null);
  const single = mode === 'single';

  // A fase troca o conteúdo e o botão focado some: leva o foco ao primário (ou
  // ao título) da nova fase, para ele não cair no body.
  useEffect(() => {
    const dialog = rootRef.current?.closest<HTMLElement>('[role="dialog"]');
    if (!dialog || rootRef.current?.contains(document.activeElement)) return;
    dialog
      .querySelector<HTMLElement>(
        '[data-autofocus]:not([disabled]):not([aria-disabled="true"])'
      )
      ?.focus();
  }, [phase]);

  const counts: Record<string, number> = {};
  const keyById = new Map(catalog.categories.map((c) => [c._id, c.key]));
  for (const item of catalog.items) {
    const key = keyById.get(item.categoryId);
    if (key) counts[key] = (counts[key] ?? 0) + 1;
  }

  const current = stepOf(phase);
  const labels = [
    'Arquivo',
    single ? 'Categoria' : 'Categorias',
    'Revisar',
    'Confirmar',
    'Aplicar',
  ];
  const steps = (
    <ol className={handles.itemImpSteps} aria-label="Passos">
      {labels.map((label, i) => (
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
        {labels.map((label, i) => (
          <i key={label} data-on={i <= current ? '' : undefined} />
        ))}
      </li>
    </ol>
  );

  const row = single ? singleRowOf(imp.sheet.grid) : null;
  const item = preview?.report.categories[0]?.items[0];
  const nothing = !!totals && totals.toApply === 0;

  let body: React.ReactNode = null;
  let foot: React.ReactNode = null;
  let note: React.ReactNode = null;
  let title = single ? 'Importar um item' : 'Importar vários itens';

  if (phase === 'file') {
    body = (
      <CsvFile
        mode={mode}
        source={imp.source}
        sheet={imp.sheet}
        problem={imp.fileProblem ?? imp.problem}
        onFile={imp.pickFile}
        onPaste={imp.setPaste}
        onEncoding={imp.setEncoding}
        onClear={imp.clearSource}
        onSwitchToMany={imp.switchToMany}
      />
    );
    note =
      imp.source.kind === null
        ? 'Escolha um arquivo ou cole as células.'
        : !imp.ready
          ? 'Corrija o arquivo para continuar.'
          : null;
    foot = (
      <>
        <ItemButton onClick={onClose}>Cancelar</ItemButton>
        <ItemButton
          variant="primary"
          disabled={!imp.ready}
          data-autofocus
          onClick={imp.toTarget}
        >
          Continuar
        </ItemButton>
      </>
    );
  } else if (phase === 'target') {
    title = single ? 'Escolha a categoria' : 'Para onde vai cada linha';
    body = single ? (
      <CsvTarget
        categories={catalog.categories}
        counts={counts}
        shops={catalog.shops}
        categoryKey={imp.categoryKey}
        onCategory={imp.setCategoryKey}
        fromShortcut={
          !!initialCategoryKey && imp.categoryKey === initialCategoryKey
        }
        row={row}
        probe={imp.probe}
        columnMap={imp.columnMap}
        onColumn={imp.setColumn}
        problem={imp.problem}
      />
    ) : (
      <CsvCategories
        headers={imp.sheet.grid[0] ?? []}
        columnChoice={imp.columnChoice}
        columnIndex={imp.columnIndex}
        columnUnset={imp.columnUnset}
        onColumn={imp.setColumnChoice}
        rows={imp.sheet.rows}
        values={imp.values}
        choices={imp.choices}
        onChoose={imp.choose}
        pending={imp.pending}
        needsShop={imp.needsShop}
        newShop={imp.newShop}
        onNewShop={imp.setNewShop}
        categories={catalog.categories}
        counts={counts}
        shops={catalog.shops}
        categoryKey={imp.categoryKey}
        onCategory={imp.setCategoryKey}
        blankKey={imp.blankKey}
        onBlank={imp.setBlankKey}
        existing={imp.existing}
        onExisting={imp.setExisting}
        existCount={
          imp.probe?.status === 'ready' && imp.probe.data
            ? existingCount(imp.probe.data.report)
            : null
        }
        problem={imp.problem}
      />
    );
    note = imp.blocker;
    foot = (
      <>
        <ItemButton onClick={imp.toFile}>Voltar</ItemButton>
        <ItemButton
          variant="primary"
          disabled={!imp.canBuild}
          data-autofocus
          onClick={imp.review}
        >
          Revisar
        </ItemButton>
      </>
    );
  } else if (phase === 'building') {
    title = 'Montando a prévia…';
    body = (
      <div className={handles.itemImpPad}>
        <SkeletonStatus>Comparando com o catálogo…</SkeletonStatus>
        {[0, 1, 2].map((n) => (
          <div key={n} className={handles.itemImpSkRow}>
            <Skeleton>Lendo a planilha e comparando com o catálogo…</Skeleton>
          </div>
        ))}
      </div>
    );
    foot = (
      <>
        <ItemButton onClick={onClose} data-autofocus>
          Cancelar
        </ItemButton>
        <ItemButton variant="primary" disabled>
          Continuar
        </ItemButton>
      </>
    );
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
  } else if (phase === 'error') {
    title = 'A gravação parou no meio';
    body = (
      <div className={handles.itemImpPad}>
        <Notice tone="err" title="Parte foi gravada">
          <p>
            A gravação não terminou. O que já entrou fica no catálogo; montar a
            prévia de novo, com o mesmo arquivo, mostra só o que falta.
          </p>
          {imp.partial && (
            <ul>
              <li>Detalhe: {imp.partial}</li>
            </ul>
          )}
        </Notice>
      </div>
    );
    foot = (
      <>
        <ItemButton onClick={onClose}>Fechar</ItemButton>
        <ItemButton variant="primary" data-autofocus onClick={imp.rebuild}>
          Montar a prévia de novo
        </ItemButton>
      </>
    );
  } else if (phase === 'done' && imp.applied) {
    const r = imp.applied.report;
    const t = r.totals;
    const touched = r.categories.filter(
      (c) => c.isNew || c.created > 0 || c.updated > 0
    );
    const flagged = r.categories.reduce(
      (n, c) => n + c.items.filter((i) => i.warnings.length > 0).length,
      0
    );
    title = 'Importação aplicada';
    const headline = single
      ? `${item?.name ?? 'Item'} ${t.created > 0 ? `entrou em ${r.categories[0]?.name}` : 'atualizado'}`
      : t.created + t.updated === 0
        ? 'Nada novo para gravar'
        : [
            t.created && plural(t.created, 'item novo', 'itens novos'),
            t.updated && plural(t.updated, 'atualizado', 'atualizados'),
          ]
            .filter(Boolean)
            .join(' · ');
    body = (
      <div className={handles.itemImpPad}>
        <div className={own.itemCsvDoneHead}>
          <Pill tone="ok">concluída</Pill>
          <h4>{headline}</h4>
          {!single && (
            <p>
              {[
                t.newCategories > 0 &&
                  plural(
                    t.newCategories,
                    'categoria criada',
                    'categorias criadas'
                  ),
                t.skippedRows > 0 &&
                  `${plural(t.skippedRows, 'linha ficou', 'linhas ficaram')} de fora`,
              ]
                .filter(Boolean)
                .join(', ')}
            </p>
          )}
        </div>
        {flagged > 0 && (
          <Notice
            title={`${plural(flagged, 'item entrou', 'itens entraram')} com aviso`}
          >
            <p>Ficam marcados “revisar” no catálogo.</p>
          </Notice>
        )}
        <div className={own.itemCsvDoneList}>
          {touched.map((c) => (
            <div key={c.key} className={own.itemCsvDoneItem}>
              <strong>{c.name}</strong>
              <small>
                {[
                  c.isNew && 'nova',
                  c.created > 0 && plural(c.created, 'novo', 'novos'),
                  c.updated > 0 &&
                    plural(c.updated, 'atualizado', 'atualizados'),
                  shopOf(c.shop, catalog.shops).label,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              <ItemButton small onClick={() => onOpenCategory(c.key)}>
                Abrir
              </ItemButton>
            </div>
          ))}
        </div>
      </div>
    );
    foot = (
      <ItemButton variant="primary" data-autofocus onClick={onClose}>
        Voltar ao catálogo
      </ItemButton>
    );
  } else if ((phase === 'review' || phase === 'confirm') && preview && totals) {
    title = single
      ? item && item.status !== 'created'
        ? 'Prévia: atualizar um item'
        : 'Prévia: um item novo'
      : 'Prévia da importação';
    if (nothing) {
      body = (
        <div className={handles.itemImpPad}>
          <div className={handles.itemImpEmptyState}>
            <InfoIcon aria-hidden="true" />
            <h4>Nada muda</h4>
            <p>
              {single
                ? 'O item já está igual no catálogo.'
                : `As ${plural(preview.report.rows, 'linha', 'linhas')} da planilha já estão iguais no catálogo.`}
            </p>
            <ItemButton onClick={imp.toFile}>Escolher outro arquivo</ItemButton>
          </div>
        </div>
      );
      foot = (
        <ItemButton variant="primary" data-autofocus onClick={onClose}>
          Fechar
        </ItemButton>
      );
    } else {
      body = (
        <CsvReview
          mode={mode}
          preview={preview}
          totals={totals}
          catalog={catalog.categories}
          shops={catalog.shops}
          row={row}
          banner={imp.banner}
          section={imp.section}
          onSection={imp.setSection}
          showUnchanged={imp.showUnchanged}
          onShowUnchanged={imp.setShowUnchanged}
          onCategories={imp.toTarget}
        />
      );
      foot = (
        <>
          <ItemButton onClick={imp.toTarget}>Voltar</ItemButton>
          <ItemButton
            variant="primary"
            data-autofocus
            onClick={imp.openConfirm}
          >
            Continuar
          </ItemButton>
        </>
      );
    }
  }

  const confirm = (() => {
    if (phase !== 'confirm' || !preview || !totals || nothing) return null;
    const cat = preview.report.categories[0];
    const numbers: IConfirmNumber[] = [
      ...(single
        ? []
        : [
            {
              value: totals.newCategories,
              label:
                totals.newCategories === 1
                  ? 'categoria nova'
                  : 'categorias novas',
              tone: totals.newCategories ? 'ok' : 'zero',
            } as IConfirmNumber,
          ]),
      {
        value: totals.created,
        label: totals.created === 1 ? 'item novo' : 'itens novos',
        tone: totals.created ? 'ok' : 'zero',
      },
      {
        value: totals.updated,
        label: totals.updated === 1 ? 'atualizado' : 'atualizados',
        tone: totals.updated ? 'ok' : 'zero',
      },
    ];
    const changes = totals.created + totals.updated + totals.newCategories;
    const label = single
      ? totals.created > 0
        ? 'Criar item'
        : 'Atualizar'
      : `Aplicar ${plural(changes, 'mudança', 'mudanças')}`;
    const lines = totals.noCategoryLines.length;
    const creates = [
      totals.newCategories > 0 &&
        plural(totals.newCategories, 'categoria', 'categorias'),
      totals.created > 0 && plural(totals.created, 'item', 'itens'),
    ].filter(Boolean);
    return (
      <ConfirmView
        numbers={numbers}
        ack={false}
        onAck={() => {}}
        label={label}
        onBack={imp.closeConfirm}
        onApply={imp.apply}
      >
        {single ? (
          totals.created > 0 ? (
            <>
              Cria <strong>{item?.name}</strong> em {cat?.name} (
              {shopOf(cat?.shop ?? '', catalog.shops).label}).
            </>
          ) : (
            <>
              Atualiza <strong>{item?.name}</strong> em {cat?.name}.
            </>
          )
        ) : (
          <>
            {creates.length > 0 && (
              <>
                Cria <strong>{creates.join(' e ')}</strong>
                {totals.updated > 0 ? '; ' : '. '}
              </>
            )}
            {totals.updated > 0 && (
              <>
                {creates.length > 0 ? 'atualiza' : 'Atualiza'}{' '}
                <strong>{totals.updated}</strong>.{' '}
              </>
            )}
            {lines > 0 &&
              `${plural(lines, 'linha sem categoria fica', 'linhas sem categoria ficam')} de fora.`}
          </>
        )}
      </ConfirmView>
    );
  })();

  const done = phase === 'done';
  return (
    <Modal
      isOpen
      onClose={onClose}
      variant="sheet"
      eyebrow={`Importar planilha · ${single ? 'um item' : 'vários itens'}`}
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
      {confirm}
    </Modal>
  );
};

export default CsvModal;
