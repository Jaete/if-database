'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { shopOf, type IShopView } from '@/lib/itemCatalog';
import Notice from '../../Notice';
import Pill from '../../Pill';
import type { CsvReport, ICsvTotals } from '../../csvFlow';
import type { CsvBanner } from '../../useCsvImport';
import CsvSummaryHandles from './handles';

interface IProps {
  report: CsvReport;
  totals: ICsvTotals;
  shops: IShopView[];
  banner: CsvBanner;
  onItems: () => void;
  onWarnings: () => void;
  // Volta ao passo das categorias (linhas sem categoria, itens que já existem).
  onCategories: () => void;
}

/** Revisar · Resumo (vários itens): o que muda e o que fica de fora. */
const Summary = ({
  report,
  totals,
  shops,
  banner,
  onItems,
  onWarnings,
  onCategories,
}: IProps) => {
  const handles = useCssHandles(CsvSummaryHandles);
  const skipping = report.existing === 'skip';
  const lines = totals.noCategoryLines;

  const tiles = [
    {
      label: 'Novos',
      value: totals.created,
      sub: plural(
        report.categories.filter((c) => c.created > 0).length,
        'categoria',
        'categorias'
      ),
    },
    skipping
      ? { label: 'Pulados', value: totals.skipped, sub: 'já existem' }
      : { label: 'Atualizados', value: totals.updated, sub: undefined },
    { label: 'Sem mudança', value: totals.unchanged, sub: undefined },
    {
      label: 'Categorias novas',
      value: totals.newCategories,
      sub: report.categories
        .filter((c) => c.isNew)
        .map((c) => c.name)
        .join(', '),
    },
  ];

  return (
    <div className={handles.itemImpSum}>
      {banner === 'expired' && (
        <Notice tone="info" title="A prévia expirou e foi refeita">
          <p>
            Com o mesmo arquivo e as mesmas escolhas. Confira se algo mudou
            antes de continuar.
          </p>
        </Notice>
      )}
      {banner === 'changed' && (
        <Notice title="O catálogo mudou desde a prévia">
          <p>
            Alguém editou itens ou categorias enquanto você revisava, então nada
            foi gravado. Esta já é a prévia nova: confira e aplique de novo.
          </p>
        </Notice>
      )}

      <div className={handles.itemImpTiles}>
        {tiles.map((t) => (
          <button
            key={t.label}
            type="button"
            className={handles.itemImpTile}
            data-zero={t.value === 0 ? '' : undefined}
            onClick={onItems}
          >
            <b>{t.value}</b>
            {t.label}
            {t.sub && <small className={handles.itemImpTileSub}>{t.sub}</small>}
          </button>
        ))}
      </div>

      {lines.length > 0 && (
        <Notice
          title={`${plural(lines.length, 'linha sem categoria fica', 'linhas sem categoria ficam')} de fora`}
        >
          <p>
            {lines.length === 1 ? 'Linha' : 'Linhas'}{' '}
            {lines.slice(0, 8).join(', ')}
            {lines.length > 8 ? ` e mais ${lines.length - 8}` : ''}.{' '}
            <button
              type="button"
              className={handles.itemImpLink}
              onClick={onCategories}
            >
              Escolher uma categoria
            </button>
          </p>
        </Notice>
      )}

      {totals.newColumns > 0 && (
        <Notice
          tone="info"
          title={`${plural(totals.newColumns, 'coluna nova será criada', 'colunas novas serão criadas')}`}
        >
          <p>
            A categoria existente ainda não tem essas colunas; elas serão
            adicionadas automaticamente ao aplicar.
          </p>
        </Notice>
      )}

      {totals.warnings > 0 && (
        <Notice title={plural(totals.warnings, 'aviso', 'avisos')}>
          <p>
            Não impedem aplicar.{' '}
            <button
              type="button"
              className={handles.itemImpLink}
              onClick={onWarnings}
            >
              Ver avisos
            </button>
          </p>
        </Notice>
      )}

      <div className={handles.itemImpBox}>
        <div className={handles.itemImpBoxHead}>
          <h4>Por categoria</h4>
          <span>{plural(report.rows, 'linha', 'linhas')}</span>
        </div>
        <table className={handles.itemImpShopTbl}>
          <thead>
            <tr>
              <th scope="col">Categoria</th>
              <th scope="col">Destino</th>
              <th scope="col" className={handles.itemImpNum}>
                Novos
              </th>
              <th scope="col" className={handles.itemImpNum}>
                {skipping ? 'Pulados' : 'Atualizados'}
              </th>
              <th scope="col" className={handles.itemImpNum}>
                Iguais
              </th>
            </tr>
          </thead>
          <tbody>
            {report.categories.map((c) => (
              <tr key={c.key}>
                <td className={handles.itemImpShopCell}>
                  <b>{c.name}</b>
                </td>
                <td>
                  {c.isNew && <Pill tone="info">nova</Pill>}{' '}
                  {shopOf(c.shop, shops).label}
                </td>
                <td className={handles.itemImpNum} data-l="Novos">
                  {c.created}
                </td>
                <td
                  className={handles.itemImpNum}
                  data-l={skipping ? 'Pulados' : 'Atualizados'}
                >
                  {skipping ? c.skipped : c.updated}
                </td>
                <td className={handles.itemImpNum} data-l="Iguais">
                  {c.unchanged}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default Summary;
