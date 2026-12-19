'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import ItemButton from '../../../ItemButton';
import Notice from '../Notice';
import Pill, { type PillTone } from '../Pill';
import { shopLines } from '../flow';
import type { IResponse } from '../useImportModal';
import ItemImportReportHandles from './handles';

interface IProps {
  applied: IResponse;
  // Fecha o modal e vai à categoria no catálogo.
  onOpenCategory: (key: string) => void;
}

const COLUMN_RESULT: Record<string, { label: string; tone?: PillTone }> = {
  create: { label: 'criada', tone: 'ok' },
  write: { label: 'gravada', tone: 'info' },
  update: { label: 'atualizada', tone: 'info' },
  kept: { label: 'mantida', tone: 'acc' },
};

/** Importação concluída: o que foi gravado, por loja, e atalhos às categorias. */
const Report = ({ applied, onOpenCategory }: IProps) => {
  const handles = useCssHandles(ItemImportReportHandles);
  const r = applied.report;
  const created = r.items.created + r.effects.created + r.categories.created;
  const updated = r.items.updated + r.effects.updated + r.categories.updated;
  const offShop = r.items.offShop + r.effects.offShop + r.categories.offShop;
  const kept =
    r.items.blockedFields +
    r.effects.blockedFields +
    r.categories.blockedFields;
  const total = created + updated + offShop;
  const lines = shopLines(r).filter((l) => !l.blocked);
  const columns = r.columns.filter((c) => c.action !== 'unchanged');
  const flagged = applied.warnings.filter((w) => w.item).length;

  return (
    <div className={handles.itemImpDone}>
      <div className={handles.itemImpDoneHead}>
        <Pill tone="ok">concluída</Pill>
        <h4>
          {total === 0
            ? 'Nada novo para gravar'
            : plural(total, 'mudança gravada', 'mudanças gravadas')}
        </h4>
        <p>
          {created} {created === 1 ? 'novo' : 'novos'}, {updated}{' '}
          {updated === 1 ? 'atualizado' : 'atualizados'}, {offShop}{' '}
          {offShop === 1 ? 'saiu' : 'saíram'} da loja.{' '}
          {kept > 0 &&
            `${plural(kept, 'campo protegido manteve', 'campos protegidos mantiveram')} o valor do app. `}
          {r.blockedShops.map((b) => `${b.title} (${b.id}) ficou de fora. `)}
        </p>
      </div>

      {flagged > 0 && (
        <Notice
          title={`${plural(flagged, 'item entrou', 'itens entraram')} com aviso`}
        >
          <p>Ficam marcados “revisar” no catálogo.</p>
        </Notice>
      )}

      <div className={handles.itemImpBox}>
        <div className={handles.itemImpBoxHead}>
          <h4>Por loja</h4>
        </div>
        <table className={handles.itemImpShopTbl}>
          <thead>
            <tr>
              <th scope="col">Loja</th>
              <th scope="col" className={handles.itemImpNum}>
                Categorias
              </th>
              <th scope="col" className={handles.itemImpNum}>
                Novos
              </th>
              <th scope="col" className={handles.itemImpNum}>
                Alterados
              </th>
              <th scope="col" className={handles.itemImpNum}>
                Saíram
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td className={handles.itemImpShopCell}>
                  <b>{l.title}</b> · {l.id}
                </td>
                <td className={handles.itemImpNum} data-l="Categorias">
                  {l.result.categories}
                </td>
                <td className={handles.itemImpNum} data-l="Novos">
                  {l.result.created}
                </td>
                <td className={handles.itemImpNum} data-l="Alterados">
                  {l.result.updated}
                </td>
                <td className={handles.itemImpNum} data-l="Saíram">
                  {l.result.offShop}
                </td>
              </tr>
            ))}
            {r.blockedShops.map((b) => (
              <tr key={b.id}>
                <td className={handles.itemImpShopCell}>
                  <b>{b.title}</b> · {b.id}
                </td>
                <td colSpan={4}>
                  <Pill tone="err">bloqueada</Pill>
                </td>
              </tr>
            ))}
            <tr>
              <td className={handles.itemImpShopCell}>
                <b>Efeitos de eventos</b> · t280
              </td>
              <td className={handles.itemImpNum}>—</td>
              <td className={handles.itemImpNum} data-l="Novos">
                {r.effects.created}
              </td>
              <td className={handles.itemImpNum} data-l="Alterados">
                {r.effects.updated}
              </td>
              <td className={handles.itemImpNum} data-l="Saíram">
                {r.effects.offShop}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {columns.length > 0 && (
        <div>
          <p className={handles.itemImpCap}>Categorias com colunas</p>
          <div className={handles.itemImpCatList}>
            {columns.map((c) => (
              <div key={c.key} className={handles.itemImpCatItem}>
                <strong>{c.name}</strong>
                <small>
                  {plural(c.itemCount, 'item', 'itens')} ·{' '}
                  {plural(c.columns.length, 'coluna', 'colunas')}
                </small>
                <Pill tone={COLUMN_RESULT[c.action]?.tone}>
                  {COLUMN_RESULT[c.action]?.label}
                </Pill>
                <ItemButton small onClick={() => onOpenCategory(c.key)}>
                  Abrir
                </ItemButton>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default Report;
