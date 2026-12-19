'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { AlertIcon } from '../../../Icons';
import ItemButton from '../../../ItemButton';
import Notice from '../Notice';
import Pill from '../Pill';
import { shopLines, type IImportRow, type ITotals } from '../flow';
import type { IResponse, ImportBanner, ImportFilter } from '../useImportModal';
import ItemImportSummaryHandles from './handles';

interface IProps {
  preview: IResponse;
  totals: ITotals;
  rows: IImportRow[];
  banner: ImportBanner;
  warningCount: number;
  filter: ImportFilter;
  onTile: (filter: ImportFilter) => void;
  onWarnings: () => void;
  onReread: () => void;
  onBackToShops: () => void;
}

const FORMAT_LABEL = { v2: 'formato novo', legacy: 'formato antigo' } as const;

/** Revisar · Resumo: o que muda, por loja, e o que exige atenção. */
const Summary = ({
  preview,
  totals,
  rows,
  banner,
  warningCount,
  filter,
  onTile,
  onWarnings,
  onReread,
  onBackToShops,
}: IProps) => {
  const handles = useCssHandles(ItemImportSummaryHandles);
  const { report } = preview;
  const lines = shopLines(report);
  const offNames = rows
    .filter((r) => r.status === 'offShop')
    .map((r) => r.name);

  const tiles: {
    key: ImportFilter;
    label: string;
    value: number;
    sub?: string;
  }[] = [
    { key: 'created', label: 'Novos', value: totals.created },
    {
      key: 'updated',
      label: 'Alterados',
      value: totals.updated,
      sub:
        totals.sheetImpact > 0
          ? `${totals.sheetImpact} ${totals.sheetImpact === 1 ? 'muda' : 'mudam'} nas fichas`
          : undefined,
    },
    { key: 'offShop', label: 'Saíram da loja', value: totals.offShop },
    { key: 'protected', label: 'Protegidos', value: totals.protected },
  ];

  return (
    <div className={handles.itemImpSum}>
      {banner === 'expired' && (
        <Notice tone="info" title="A prévia expirou e foi lida de novo">
          <p>
            Passou o tempo da prévia. Esta já é a prévia nova; confira se algo
            mudou antes de continuar.
          </p>
        </Notice>
      )}
      {banner === 'changed' && (
        <Notice title="O catálogo mudou desde a prévia">
          <p>
            Alguém editou itens ou categorias enquanto você revisava, então nada
            foi gravado. Esta já é a prévia nova: revise de novo e aplique.
          </p>
        </Notice>
      )}

      {report.blockedShops.map((b) => (
        <Notice
          key={b.id}
          tone="err"
          title={`${b.title} (${b.id}) bloqueada`}
          actions={
            <>
              <ItemButton small onClick={onReread}>
                Ler de novo
              </ItemButton>
              <ItemButton small variant="ghost" onClick={onBackToShops}>
                Voltar às lojas
              </ItemButton>
            </>
          }
        >
          <p>
            A leitura trouxe <b>{b.loaded}</b>{' '}
            {b.loaded === 1 ? 'item' : 'itens'} e o catálogo tem <b>{b.had}</b>:{' '}
            {b.reason}. Esta loja não é aplicada, e nada dela sai da loja. As
            outras seguem normalmente.
          </p>
        </Notice>
      ))}

      <div
        className={handles.itemImpTiles}
        role="group"
        aria-label="Filtrar por situação"
      >
        {tiles.map((t) => (
          <button
            key={t.key}
            type="button"
            className={handles.itemImpTile}
            aria-pressed={filter === t.key}
            data-zero={t.value === 0 ? '' : undefined}
            onClick={() => onTile(t.key)}
          >
            <b>{t.value}</b>
            {t.label}
            {t.sub && <small className={handles.itemImpTileSub}>{t.sub}</small>}
          </button>
        ))}
      </div>

      {report.sheetImpact.length > 0 && (
        <div className={handles.itemImpBox}>
          <div className={handles.itemImpBoxHead}>
            <h4>Muda nas fichas</h4>
            <span>
              {plural(
                report.sheetImpact.length,
                'item usado em fichas de jogador',
                'itens usados em fichas de jogador'
              )}
            </span>
          </div>
          <ul className={handles.itemImpImpact}>
            {report.sheetImpact.map((impact) => {
              const changes =
                rows
                  .find((r) => r.entity === 'item' && r.key === impact.key)
                  ?.changes.filter((c) => impact.fields.includes(c.field)) ??
                [];
              return (
                <li key={impact.key}>
                  <span className={handles.itemImpImpactName}>
                    {impact.name}
                    <small>{impact.group}</small>
                  </span>
                  <span className={handles.itemImpImpactChg}>
                    {changes.map((c) => (
                      <span key={c.field}>
                        <Pill tone="info">{c.label}</Pill>
                        <del>{c.before}</del>
                        <span aria-hidden="true"> → </span>
                        <span className={handles.itemImpSr}>para</span>
                        <ins>{c.after}</ins>
                      </span>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {offNames.length > 0 && (
        <Notice
          title={`${plural(offNames.length, 'registro sai', 'registros saem')} da loja`}
        >
          <p>
            {offNames.slice(0, 6).join(', ')}
            {offNames.length > 6 ? ` e mais ${offNames.length - 6}` : ''}{' '}
            {offNames.length === 1 ? 'não está' : 'não estão'} mais no fórum.
            Saem do catálogo; as fichas que já os têm mantêm a cópia.
          </p>
        </Notice>
      )}

      {warningCount > 0 && (
        <Notice title={plural(warningCount, 'aviso', 'avisos')}>
          <p>
            Não impedem aplicar: os itens entram marcados “revisar”.{' '}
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
          <h4>Por loja</h4>
          <span>lidos agora / tinha no catálogo</span>
        </div>
        <table className={handles.itemImpShopTbl}>
          <thead>
            <tr>
              <th scope="col">Loja</th>
              <th scope="col">Formato</th>
              <th scope="col" className={handles.itemImpNum}>
                Lidos / tinha
              </th>
              <th scope="col">Resultado</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((shop) => {
              const r = shop.result;
              const parts = [
                r.created ? plural(r.created, 'novo', 'novos') : '',
                r.updated ? plural(r.updated, 'alterado', 'alterados') : '',
                r.offShop ? plural(r.offShop, 'sai', 'saem') : '',
              ].filter(Boolean);
              return (
                <tr key={shop.id}>
                  <td className={handles.itemImpShopCell}>
                    <b>{shop.title}</b>{' '}
                    <span className={handles.itemImpShopId}>{shop.id}</span>
                  </td>
                  <td>
                    <Pill tone={shop.format === 'v2' ? 'ok' : undefined}>
                      {FORMAT_LABEL[shop.format]}
                    </Pill>
                  </td>
                  <td className={handles.itemImpNum}>
                    {shop.loaded} / {shop.had}
                  </td>
                  <td>
                    {shop.blocked ? (
                      <Pill tone="err" icon={<AlertIcon aria-hidden="true" />}>
                        bloqueada
                      </Pill>
                    ) : (
                      <span>{parts.join(' · ') || 'sem mudança'}</span>
                    )}
                  </td>
                </tr>
              );
            })}
            <tr>
              <td className={handles.itemImpShopCell}>
                <b>Efeitos de eventos</b>{' '}
                <span className={handles.itemImpShopId}>t280</span>
              </td>
              <td>
                <Pill>efeitos</Pill>
              </td>
              <td className={handles.itemImpNum}>—</td>
              <td>
                <span>
                  {[
                    totals.effects.created
                      ? plural(totals.effects.created, 'novo', 'novos')
                      : '',
                    totals.effects.updated
                      ? plural(totals.effects.updated, 'alterado', 'alterados')
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'sem mudança'}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default Summary;
