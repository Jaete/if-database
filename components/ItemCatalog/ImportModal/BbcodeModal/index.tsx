'use client';

import { useEffect, useId, useRef } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { shopOf, type ICatalog } from '@/lib/itemCatalog';
import { AlertIcon, InfoIcon } from '../../../Icons';
import ItemButton from '../../../ItemButton';
import Modal from '../../../Modal';
import Skeleton, { SkeletonStatus } from '../../../Skeleton';
import CategoryPicker from '../CategoryPicker';
import ConfirmView, { type IConfirmNumber } from '../ConfirmView';
import CsvReview from '../CsvReview';
import Notice from '../Notice';
import Pill from '../Pill';
import ShopSelect from '../ShopSelect';
import ItemImportHandles from '../handles';
import BbcodeModalHandles from './handles';
import { useBbcodeImport, type BbcodePhase } from './useBbcodeImport';
import '@/styles/components/itemImport.scss';
import '@/styles/components/itemImportCsv.scss';

interface IProps {
  catalog: ICatalog;
  // A seção aberta no catálogo: já vem marcada para a categoria nova.
  initialShop?: string | null;
  onClose: () => void;
  onApplied: () => void | Promise<void>;
  onOpenCategory: (key: string) => void;
}

const LABELS = ['BBCode', 'Categoria', 'Revisar', 'Confirmar', 'Aplicar'];
const PREVIEW_ROWS = 5;

const stepOf = (phase: BbcodePhase): number => {
  if (phase === 'input') return 0;
  if (phase === 'target') return 1;
  if (phase === 'building' || phase === 'review') return 2;
  if (phase === 'confirm') return 3;
  return 4;
};

/**
 * Importação a partir de um post BBCode (uma ou várias tabelas):
 * permite juntar tudo em uma categoria ou separar cada tabela em uma categoria
 * própria. Colunas faltantes em categoria existente são criadas com aviso.
 */
const BbcodeModal = ({
  catalog,
  initialShop = null,
  onClose,
  onApplied,
  onOpenCategory,
}: IProps) => {
  const handles = useCssHandles(ItemImportHandles);
  const own = useCssHandles(BbcodeModalHandles);
  const imp = useBbcodeImport({
    onApplied,
    shops: catalog.shops,
    initialShop,
  });
  const { phase, parsed, preview, totals } = imp;
  const rootRef = useRef<HTMLDivElement>(null);
  const pasteId = useId();
  const tableId = useId();
  const nameId = useId();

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
  const steps = (
    <ol className={handles.itemImpSteps} aria-label="Passos">
      {LABELS.map((label, i) => (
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
        {LABELS.map((label, i) => (
          <i key={label} data-on={i <= current ? '' : undefined} />
        ))}
      </li>
    </ol>
  );

  const multiple = imp.selectedIndices.length > 1;
  const nothing = !!totals && totals.toApply === 0;
  let body: React.ReactNode = null;
  let foot: React.ReactNode = null;
  let note: React.ReactNode = null;
  let title = 'Importar de BBCode';

  if (phase === 'input') {
    const shown = imp.grid.slice(0, PREVIEW_ROWS + 1);
    const dataRows = imp.activeTable?.rows.length ?? 0;
    const cols = imp.activeTable?.headers.length ?? 0;
    const totalItems = imp.selectedIndices.reduce(
      (n, idx) => n + (parsed.tables[idx]?.rows.length ?? 0),
      0
    );

    body = (
      <div className={handles.itemImpPad}>
        <div className={own.itemCsvPaste}>
          <label className={own.itemCsvPasteLabel} htmlFor={pasteId}>
            Cole o BBCode da categoria
          </label>
          <textarea
            id={pasteId}
            rows={imp.hasContent ? 7 : 11}
            value={imp.text}
            spellCheck={false}
            placeholder="[center][size=22][b]EQUIPAMENTOS DE EXPLORAÇÃO[/b][/size]&#10;[img]https://...[/img][/center]&#10;&#10;[table]&#10;[tr][td][b]Imagem[/b][/td][td][b]Nome[/b][/td]...[/tr]&#10;[/table]"
            onChange={(e) => imp.updateText(e.target.value)}
          />
        </div>

        {imp.hasContent && (
          <div>
            <ItemButton small variant="ghost" onClick={imp.clearText}>
              Limpar
            </ItemButton>
          </div>
        )}

        {imp.hasContent && parsed.error && (
          <Notice tone="err" title="Não consegui ler o BBCode">
            <p>{parsed.error}</p>
          </Notice>
        )}

        {imp.hasContent && !parsed.error && (
          <>
            <div className={own.itemBbMeta}>
              <div className={own.itemBbMetaRow}>
                <span>
                  <b>Título:</b> {parsed.title || <em>não detectado</em>}
                </span>
                <span>
                  <b>Capa:</b>{' '}
                  {parsed.banner ? (
                    <Pill tone="ok">ok</Pill>
                  ) : (
                    <em>sem capa válida</em>
                  )}
                </span>
                <span>
                  <b>Tabelas:</b> {parsed.tables.length} ({totalItems}{' '}
                  {totalItems === 1 ? 'item selecionado' : 'itens selecionados'}
                  )
                </span>
                <span>
                  <b>Regras / notas:</b> {parsed.notes.length}
                </span>
              </div>
              {parsed.banner && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={parsed.banner}
                  alt="Prévia da capa"
                  className={own.itemBbThumb}
                />
              )}
              {parsed.description && <p>{parsed.description}</p>}

              {parsed.tables.length > 1 && (
                <div className={own.itemBbTables}>
                  <b>Tabelas para importar</b>
                  {parsed.tables.map((t, i) => {
                    const checked = imp.selectedIndices.includes(i);
                    return (
                      <label key={i} className={own.itemBbTableRow}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => imp.toggleTable(i)}
                        />
                        <span>
                          <strong>{t.title || `Tabela ${i + 1}`}</strong>
                          <small>
                            {plural(t.rows.length, 'item', 'itens')} ·{' '}
                            {plural(t.headers.length, 'coluna', 'colunas')}
                          </small>
                        </span>
                      </label>
                    );
                  })}
                  <label className={own.itemCsvField} htmlFor={tableId}>
                    Pré-visualizar tabela
                    <select
                      id={tableId}
                      className={own.itemCsvSelect}
                      value={imp.previewIndex}
                      onChange={(e) =>
                        imp.setPreviewIndex(Number(e.target.value))
                      }
                    >
                      {parsed.tables.map((t, i) => (
                        <option key={i} value={i}>
                          {t.title || `Tabela ${i + 1}`} (
                          {plural(t.rows.length, 'item', 'itens')})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {parsed.notes.length > 0 && (
                <ul className={own.itemBbNotes}>
                  {parsed.notes.slice(0, 4).map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                  {parsed.notes.length > 4 && (
                    <li>… e mais {parsed.notes.length - 4}</li>
                  )}
                </ul>
              )}
            </div>

            {parsed.warnings.length > 0 && (
              <Notice title={plural(parsed.warnings.length, 'aviso', 'avisos')}>
                <ul>
                  {parsed.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </Notice>
            )}

            {shown.length > 0 && (
              <div className={own.itemCsvPv}>
                <div className={own.itemCsvPvCap}>
                  <span>
                    Primeiras {Math.min(PREVIEW_ROWS, dataRows)} linhas
                    {parsed.tables.length > 1
                      ? ` · ${imp.activeTable?.title || `Tabela ${imp.previewIndex + 1}`}`
                      : ''}
                  </span>
                  <span>
                    {plural(dataRows, 'linha', 'linhas')} ·{' '}
                    {plural(cols, 'coluna', 'colunas')}
                  </span>
                </div>
                <div
                  className={own.itemCsvPvScroll}
                  tabIndex={0}
                  role="region"
                  aria-label="Prévia da tabela BBCode"
                >
                  <table className={own.itemCsvPvTable}>
                    <tbody>
                      {shown.map((row, r) => (
                        <tr key={r} data-header={r === 0 ? '' : undefined}>
                          <td className={own.itemCsvPvNum}>{r + 1}</td>
                          {row.map((cell, c) => (
                            <td key={c} title={cell}>
                              {cell === '' ? (
                                <span className={own.itemCsvPvEmpty}>
                                  vazio
                                </span>
                              ) : (
                                cell
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    );
    note = !imp.hasContent
      ? 'Cole um post com tabela [table] para continuar.'
      : imp.selectedIndices.length === 0 && !parsed.error
        ? 'Selecione pelo menos uma tabela.'
        : !imp.ready
          ? 'Corrija o BBCode para continuar.'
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
    title = multiple
      ? 'Escolha como distribuir as tabelas'
      : 'Escolha o destino';
    body = (
      <div className={handles.itemImpPad}>
        <div
          className={own.itemBbModeRow}
          role="radiogroup"
          aria-label="Destino das tabelas"
        >
          <button
            type="button"
            role="radio"
            aria-checked={imp.targetMode === 'new'}
            className={own.itemBbModeCard}
            onClick={() => imp.setTargetMode('new')}
          >
            <strong>
              {multiple ? 'Juntar em categoria nova' : 'Criar categoria nova'}
            </strong>
            <small>
              {multiple
                ? `Une as ${imp.selectedIndices.length} tabelas e colunas em uma única categoria nova.`
                : 'Na seção que você escolher, levando título, capa, descrição e regras do BBCode.'}
            </small>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={imp.targetMode === 'existing'}
            className={own.itemBbModeCard}
            onClick={() => imp.setTargetMode('existing')}
          >
            <strong>
              {multiple
                ? 'Juntar em categoria existente'
                : 'Usar categoria existente'}
            </strong>
            <small>
              Os itens entram numa categoria já criada; colunas faltantes são
              criadas automaticamente.
            </small>
          </button>
          {multiple && (
            <button
              type="button"
              role="radio"
              aria-checked={imp.targetMode === 'split'}
              className={own.itemBbModeCard}
              onClick={() => imp.setTargetMode('split')}
            >
              <strong>Uma categoria por tabela</strong>
              <small>
                Manda cada uma das {imp.selectedIndices.length} tabelas para um
                destino próprio (nova ou existente).
              </small>
            </button>
          )}
        </div>

        {imp.targetMode === 'new' && (
          <div className={own.itemBbNameRow}>
            <label className={own.itemCsvField} htmlFor={nameId}>
              Nome da categoria
              <input
                id={nameId}
                type="text"
                maxLength={80}
                className={own.itemBbTextInput}
                value={imp.categoryName}
                placeholder="Ex.: Equipamentos de Exploração"
                onChange={(e) => imp.setCategoryName(e.target.value)}
              />
            </label>
            <ShopSelect
              shops={catalog.shops}
              value={imp.newShop}
              onChange={imp.setNewShop}
              label="Seção"
            />
          </div>
        )}

        {imp.targetMode === 'existing' && (
          <CategoryPicker
            categories={catalog.categories}
            counts={counts}
            shops={catalog.shops}
            value={imp.categoryKey}
            onChange={imp.setCategoryKey}
            label="Categoria existente"
            note="Se faltar alguma coluna na categoria, ela será criada automaticamente (com aviso na revisão)."
          />
        )}

        {imp.targetMode === 'split' && (
          <div className={own.itemBbSplitList}>
            {imp.selectedIndices.map((idx) => {
              const table = parsed.tables[idx];
              const target = imp.splitTargetOf(idx);
              return (
                <div key={idx} className={own.itemBbSplitItem}>
                  <div className={own.itemBbSplitHead}>
                    <strong>{table.title || `Tabela ${idx + 1}`}</strong>
                    <small>
                      {plural(table.rows.length, 'item', 'itens')} ·{' '}
                      {plural(table.headers.length, 'coluna', 'colunas')}
                    </small>
                    <span
                      className={own.itemCsvSeg}
                      role="radiogroup"
                      aria-label={`Modo da tabela ${idx + 1}`}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={target.mode === 'new'}
                        onClick={() =>
                          imp.updateSplitTarget(idx, { mode: 'new' })
                        }
                      >
                        Nova
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={target.mode === 'existing'}
                        onClick={() =>
                          imp.updateSplitTarget(idx, { mode: 'existing' })
                        }
                      >
                        Existente
                      </button>
                    </span>
                  </div>
                  {target.mode === 'new' ? (
                    <div className={own.itemBbNameRow}>
                      <input
                        type="text"
                        maxLength={80}
                        className={own.itemBbTextInput}
                        aria-label={`Nome da categoria para tabela ${idx + 1}`}
                        value={target.categoryName}
                        placeholder={`Nome para tabela ${idx + 1}`}
                        onChange={(e) =>
                          imp.updateSplitTarget(idx, {
                            categoryName: e.target.value,
                            nameEdited: true,
                          })
                        }
                      />
                      <ShopSelect
                        shops={catalog.shops}
                        value={target.shop ?? imp.newShop}
                        onChange={(shop) =>
                          imp.updateSplitTarget(idx, { shop })
                        }
                        label="Seção"
                        ariaLabel={`Seção da categoria para tabela ${idx + 1}`}
                      />
                    </div>
                  ) : (
                    <CategoryPicker
                      categories={catalog.categories}
                      counts={counts}
                      shops={catalog.shops}
                      value={target.categoryKey}
                      onChange={(key) =>
                        imp.updateSplitTarget(idx, { categoryKey: key })
                      }
                      label={`Categoria para ${table.title || `Tabela ${idx + 1}`}`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className={own.itemCsvExist}>
          <b>Itens que já existem</b>
          <span className={own.itemCsvExistCount}>
            Mesmo nome na mesma categoria.
          </span>
          <span
            className={own.itemCsvSeg}
            role="radiogroup"
            aria-label="Itens que já existem"
          >
            {(['update', 'skip'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                role="radio"
                aria-checked={imp.existing === opt}
                onClick={() => imp.setExisting(opt)}
              >
                {opt === 'update' ? 'Atualizar' : 'Pular'}
              </button>
            ))}
          </span>
        </div>
      </div>
    );
    note = imp.blocker;
    foot = (
      <>
        <ItemButton onClick={imp.toInput}>Voltar</ItemButton>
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
            <Skeleton>Lendo o BBCode e comparando com o catálogo…</Skeleton>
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
            prévia de novo mostra só o que falta.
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
      (c) =>
        c.isNew ||
        c.created > 0 ||
        c.updated > 0 ||
        c.columns.some((col) => col.status === 'new')
    );
    const flagged = r.categories.reduce(
      (n, c) => n + c.items.filter((i) => i.warnings.length > 0).length,
      0
    );
    title = 'Importação aplicada';
    const headline =
      t.created + t.updated === 0
        ? 'Colunas atualizadas'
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
          {t.newCategories > 0 && (
            <p>
              {plural(
                t.newCategories,
                'categoria criada',
                'categorias criadas'
              )}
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
    title = 'Prévia da importação';
    if (nothing) {
      body = (
        <div className={handles.itemImpPad}>
          <div className={handles.itemImpEmptyState}>
            <InfoIcon aria-hidden="true" />
            <h4>Nada muda</h4>
            <p>
              As {plural(preview.report.rows, 'linha', 'linhas')} já estão
              iguais no catálogo.
            </p>
            <ItemButton onClick={imp.toInput}>Colar outro BBCode</ItemButton>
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
          mode="many"
          preview={preview}
          totals={totals}
          catalog={catalog.categories}
          shops={catalog.shops}
          row={null}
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
    const numbers: IConfirmNumber[] = [
      {
        value: totals.newCategories,
        label:
          totals.newCategories === 1 ? 'categoria nova' : 'categorias novas',
        tone: totals.newCategories ? 'ok' : 'zero',
      },
      ...(totals.newColumns > 0
        ? [
            {
              value: totals.newColumns,
              label: totals.newColumns === 1 ? 'coluna nova' : 'colunas novas',
              tone: 'ok',
            } as IConfirmNumber,
          ]
        : []),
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
    const changes =
      totals.created +
      totals.updated +
      totals.newCategories +
      totals.newColumns;
    const creates = [
      totals.newCategories > 0 &&
        plural(totals.newCategories, 'categoria', 'categorias'),
      totals.newColumns > 0 &&
        plural(totals.newColumns, 'coluna nova', 'colunas novas'),
      totals.created > 0 && plural(totals.created, 'item', 'itens'),
    ].filter(Boolean);
    return (
      <ConfirmView
        numbers={numbers}
        ack={false}
        onAck={() => {}}
        label={`Aplicar ${plural(changes, 'mudança', 'mudanças')}`}
        onBack={imp.closeConfirm}
        onApply={imp.apply}
      >
        {creates.length > 0 && (
          <>
            Cria <strong>{creates.join(' e ')}</strong>
            {totals.updated > 0 ? '; ' : '. '}
          </>
        )}
        {totals.updated > 0 && (
          <>
            {creates.length > 0 ? 'atualiza' : 'Atualiza'}{' '}
            <strong>{totals.updated}</strong>.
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
      eyebrow="Importar de BBCode"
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

export default BbcodeModal;
