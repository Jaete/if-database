'use client';

import { useId } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { norm } from '@/lib/itemColumns';
import { COLUMN_ROLE_LABELS } from '@/lib/itemColumnLabels';
import type { ICategoryView, IShopView } from '@/lib/itemCatalog';
import { SkeletonStatus } from '../../../Skeleton';
import { ChevronRightIcon } from '../../../Icons';
import CategoryPicker from '../CategoryPicker';
import Notice from '../Notice';
import Pill from '../Pill';
import { isExactColumn, type ICsvProblem, type ISingleRow } from '../csvFlow';
import { roleKind } from '../flow';
import type { ICsvResponse } from '../csvFlow';
import CsvTargetHandles from './handles';

interface IProps {
  categories: ICategoryView[];
  counts: Record<string, number>;
  shops?: IShopView[];
  categoryKey: string | null;
  onCategory: (key: string) => void;
  // A categoria veio do atalho no catálogo.
  fromShortcut: boolean;
  row: ISingleRow | null;
  probe: {
    status: 'loading' | 'ready' | 'error';
    data: ICsvResponse | null;
    problem: ICsvProblem | null;
  } | null;
  columnMap: Record<string, string>;
  onColumn: (header: string, id: string) => void;
  problem: ICsvProblem | null;
}

/** Passo Categoria (um item): onde o item entra e que coluna recebe cada campo. */
const CsvTarget = ({
  categories,
  counts,
  shops,
  categoryKey,
  onCategory,
  fromShortcut,
  row,
  probe,
  columnMap,
  onColumn,
  problem,
}: IProps) => {
  const handles = useCssHandles(CsvTargetHandles);
  const baseId = useId();
  const category = categories.find((c) => c.key === categoryKey) ?? null;
  const report = probe?.data?.report.categories[0] ?? null;
  const item = report?.items[0] ?? null;
  const exists = !!item && item.status !== 'created';
  const defs = category?.columnDefs ?? [];

  const selectedOf = (header: string): string => {
    if (header in columnMap) return columnMap[header];
    return (
      report?.columns.find((c) => norm(c.header) === norm(header))?.columnId ??
      ''
    );
  };

  const off = row
    ? row.headers.filter((h) => category && report && selectedOf(h) === '')
    : [];
  const hasImage = defs.some((d) => d.role === 'image');
  const shownProblem =
    problem ?? (probe?.status === 'error' ? probe.problem : null);

  return (
    <div className={handles.itemImpPad}>
      <CategoryPicker
        categories={categories}
        counts={counts}
        shops={shops}
        value={categoryKey}
        onChange={onCategory}
        label="Categoria"
        note={
          fromShortcut && category ? 'Categoria aberta no catálogo.' : undefined
        }
      />

      {shownProblem && (
        <Notice tone="err" title={shownProblem.title}>
          <p>{shownProblem.text}</p>
        </Notice>
      )}

      {exists && item && (
        <Notice tone="info" title={`${item.name} já está em ${category?.name}`}>
          <p>
            Os campos preenchidos substituem os atuais; campo vazio na planilha
            mantém o valor do catálogo.
          </p>
        </Notice>
      )}

      {off.length > 0 && category && (
        <Notice
          title={`${plural(off.length, 'campo fica', 'campos ficam')} de fora`}
        >
          <p>
            {category.name} não tem{' '}
            {off.length === 1 ? 'a coluna' : 'as colunas'}{' '}
            {off.map((h, i) => (
              <span key={h}>
                {i > 0 && (i === off.length - 1 ? ' e ' : ', ')}
                <b>{h}</b>
              </span>
            ))}
            . Escolha uma coluna para {off.length === 1 ? 'ele' : 'eles'} ou
            adicione no construtor.
          </p>
        </Notice>
      )}

      {category && row && (!probe || probe.status === 'loading') && (
        <SkeletonStatus>Comparando com a categoria…</SkeletonStatus>
      )}

      {category && row && report && (
        <ul
          className={handles.itemCsvMap}
          aria-label={`Campo da planilha para coluna de ${category.name}`}
        >
          <li className={handles.itemCsvMapHead} aria-hidden="true">
            <span>Campo na planilha</span>
            <span />
            <span>Coluna em {category.name}</span>
            <span>Papel</span>
          </li>
          {row.headers.map((header, i) => {
            const id = selectedOf(header);
            const def = defs.find((d) => d.id === id) ?? null;
            const kind = def ? roleKind(def.role) : null;
            const selectId = `${baseId}-${i}`;
            return (
              <li key={`${header}-${i}`} data-off={def ? undefined : ''}>
                <span className={handles.itemCsvMapField}>
                  <b>{header}</b>
                  <code title={row.row[i]}>{row.row[i]}</code>
                </span>
                <ChevronRightIcon
                  className={handles.itemCsvMapArrow}
                  aria-hidden="true"
                />
                <select
                  id={selectId}
                  className={handles.itemCsvSelect}
                  aria-label={`Coluna para ${header}`}
                  value={id}
                  onChange={(e) => onColumn(header, e.target.value)}
                >
                  <option value="">Fica de fora</option>
                  {defs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <span className={handles.itemCsvMapRole}>
                  {def ? (
                    <>
                      {kind === 'own' ? (
                        <span className={handles.itemCsvRoleOwn}>
                          coluna própria
                        </span>
                      ) : (
                        <span>
                          {kind === 'sheet'
                            ? 'ligada à ficha: '
                            : 'campo do sistema: '}
                          <b>{def.role ? COLUMN_ROLE_LABELS[def.role] : ''}</b>
                        </span>
                      )}{' '}
                      {!isExactColumn(header, def) && (
                        <Pill tone="acc">nome parecido</Pill>
                      )}
                    </>
                  ) : (
                    <Pill tone="warn">fica de fora</Pill>
                  )}
                </span>
              </li>
            );
          })}
          {hasImage && (
            <li>
              <span className={handles.itemCsvRoleOwn}>
                sem campo na planilha
              </span>
              <ChevronRightIcon
                className={handles.itemCsvMapArrow}
                aria-hidden="true"
              />
              <span>Imagem</span>
              <span className={handles.itemCsvMapRole}>
                <span className={handles.itemCsvRoleOwn}>
                  {exists ? 'mantém a imagem atual' : 'fica vazia'}
                </span>
              </span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
};

export default CsvTarget;
