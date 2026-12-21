import type {
  IBlockedShop,
  IImportDetail,
  IImportReport,
  IShopReport,
  ShopFormat,
} from '@/services/itemImport.service';
import type { ColumnRole } from '@/lib/itemColumns';

/**
 * Regras puras do fluxo de importação (escolha de lojas, leitura da resposta
 * do servidor, totais da revisão). Sem React: roda nos testes.
 */

export interface IShopOption {
  id: string;
  title: string;
  format: ShopFormat;
  paused?: string;
  // O fim do endereço do tópico que alimenta a seção hoje ("t17-loja-de-armas").
  slug: string;
  // Itens do fórum que a loja tem hoje no catálogo.
  count: number;
}

/** Um tópico do fórum Mercado, como o fórum lista hoje. */
export interface IMercadoTopicOption {
  id: string;
  slug: string;
  title: string;
}

export type ImportEntity = 'item' | 'effect' | 'category';

export interface IImportRow extends IImportDetail {
  entity: ImportEntity;
  // Algum campo travado pela curadoria (o fórum mudou, o app manda).
  blocked: boolean;
}

export const STORAGE_KEY = 'ifdb-item-import-shops';

/** Lojas que podem ser marcadas: as pausadas ficam à vista, travadas. */
export const selectable = (shops: readonly IShopOption[]): IShopOption[] =>
  shops.filter((s) => !s.paused);

/** O que o navegador guardou: lista de ids, ou `null` se nada/lixo. */
export function parseStored(raw: string | null): string[] | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return null;
    return value.filter((id): id is string => typeof id === 'string');
  } catch {
    return null;
  }
}

/**
 * Primeira vez: todas as lojas disponíveis. Depois, a última escolha, sem as
 * lojas que sumiram ou foram pausadas; se nada sobra, volta a todas.
 */
export function initialSelection(
  shops: readonly IShopOption[],
  stored: string[] | null
): string[] {
  const open = selectable(shops).map((s) => s.id);
  if (!stored) return open;
  const kept = open.filter((id) => stored.includes(id));
  return kept.length > 0 ? kept : open;
}

export type ApplyOutcome =
  | { kind: 'done' }
  // A prévia guardada se foi: lê de novo.
  | { kind: 'expired' }
  // O catálogo mudou desde a prévia: o servidor devolveu o plano novo.
  | { kind: 'changed' }
  // Outra importação em andamento: nada foi gravado.
  | { kind: 'busy' }
  // Recusada antes de gravar (400/401/403...): nada foi gravado.
  | { kind: 'rejected' }
  // Falhou durante a gravação (5xx) ou a rede caiu: parte pode ter entrado.
  | { kind: 'partial' };

/** Traduz a resposta do `POST` com `apply: true` no que a tela faz. */
export function classifyApply(res: {
  ok: boolean;
  status: number;
  data: { code?: string };
}): ApplyOutcome {
  if (res.ok) return { kind: 'done' };
  if (res.data.code === 'preview-expired') return { kind: 'expired' };
  if (res.data.code === 'plan-changed') return { kind: 'changed' };
  if (res.status === 409) return { kind: 'busy' };
  // Só erro do servidor ou rede/timeout (status 0) deixam dúvida do que entrou.
  if (res.status === 0 || res.status >= 500) return { kind: 'partial' };
  return { kind: 'rejected' };
}

export const rowsOf = (report: IImportReport): IImportRow[] =>
  [
    ...report.items.details.map((d) => ({ ...d, entity: 'item' as const })),
    ...report.effects.details.map((d) => ({ ...d, entity: 'effect' as const })),
    ...report.categories.details.map((d) => ({
      ...d,
      entity: 'category' as const,
    })),
  ].map((row) => ({
    ...row,
    blocked: row.status === 'protected' || row.changes.some((c) => c.protected),
  }));

/** A loja de um item pela chave de origem (`t17:categoria:item`). */
export const shopOfKey = (key: string): string | null =>
  /^(t\d+):/.exec(key)?.[1] ?? null;

export interface ITotals {
  created: number;
  updated: number;
  offShop: number;
  protected: number;
  unchanged: number;
  // O que a gravação escreve: registros novos, alterados e que saem da loja.
  toApply: number;
  // Categorias que gravam colunas (nova, sem colunas salvas ou atualizada).
  columnWrites: number;
  columnsKept: number;
  sheetImpact: number;
  blockedShops: number;
  // Nada a gravar: nem registro, nem coluna.
  nothing: boolean;
  items: { created: number; updated: number };
  effects: { created: number; updated: number };
  categories: { created: number; updated: number };
}

export function totalsOf(report: IImportReport): ITotals {
  const rows = rowsOf(report);
  const count = (pick: (r: IImportRow) => boolean) => rows.filter(pick).length;
  const created = count((r) => r.status === 'created');
  const updated = count((r) => r.status === 'updated');
  const offShop = count((r) => r.status === 'offShop');
  const columnWrites = report.columns.filter(
    (c) =>
      c.action === 'create' || c.action === 'write' || c.action === 'update'
  ).length;
  const split = (entity: ImportEntity) => ({
    created: count((r) => r.entity === entity && r.status === 'created'),
    updated: count((r) => r.entity === entity && r.status === 'updated'),
  });
  const toApply = created + updated + offShop;
  return {
    created,
    updated,
    offShop,
    protected: count((r) => r.blocked),
    unchanged: count((r) => r.status === 'unchanged'),
    toApply,
    columnWrites,
    columnsKept: report.columns.filter((c) => c.action === 'kept').length,
    sheetImpact: report.sheetImpact.length,
    blockedShops: report.blockedShops.length,
    nothing: toApply === 0 && columnWrites === 0,
    items: split('item'),
    effects: split('effect'),
    categories: split('category'),
  };
}

/** "Entendi" só é exigido quando algo sai da loja ou muda em ficha. */
export const needsAck = (totals: ITotals): boolean =>
  totals.offShop > 0 || totals.sheetImpact > 0;

export interface IShopResult {
  // Categorias novas da loja.
  categories: number;
  created: number;
  updated: number;
  offShop: number;
}

/** O que cada loja (e o t280, dos efeitos) faz na gravação. */
export function resultByShop(
  report: IImportReport
): Record<string, IShopResult> {
  const out: Record<string, IShopResult> = {};
  const bump = (id: string, row: IImportRow) => {
    const entry = (out[id] ??= {
      categories: 0,
      created: 0,
      updated: 0,
      offShop: 0,
    });
    if (row.status === 'created' && row.entity === 'category') {
      entry.categories += 1;
    } else if (row.status === 'created') entry.created += 1;
    else if (row.status === 'updated') entry.updated += 1;
    else if (row.status === 'offShop') entry.offShop += 1;
  };
  for (const row of rowsOf(report)) {
    if (row.entity === 'effect') bump('t280', row);
    else {
      const shop = shopOfKey(row.key);
      if (shop) bump(shop, row);
    }
  }
  return out;
}

export interface IShopLine extends IShopReport {
  result: IShopResult;
  blockedBy?: IBlockedShop;
}

export const shopLines = (report: IImportReport): IShopLine[] => {
  const results = resultByShop(report);
  return report.shops.map((shop) => ({
    ...shop,
    result: results[shop.id] ?? {
      categories: 0,
      created: 0,
      updated: 0,
      offShop: 0,
    },
    blockedBy: report.blockedShops.find((b) => b.id === shop.id),
  }));
};

// O que as fichas leem do item: dano, propriedades, pacote, CA e efeitos.
const SHEET_ROLES: readonly ColumnRole[] = [
  'damage',
  'properties',
  'packSize',
  'ac',
  'effects',
];

/** Como a tela chama o papel da coluna. */
export const roleKind = (
  role: ColumnRole | null
): 'sheet' | 'system' | 'own' =>
  role === null ? 'own' : SHEET_ROLES.includes(role) ? 'sheet' : 'system';

/** O diff do relatório tem algo a mostrar? */
export const hasDiff = (diff: {
  added: unknown[];
  missing: unknown[];
  typeMismatch: unknown[];
}) => diff.added.length + diff.missing.length + diff.typeMismatch.length > 0;

export interface IWarningEntry {
  // Categoria ou item a que o aviso pertence (agrupa a lista).
  group: string;
  title: string | null;
  message: string;
}

export interface IWarningGroups {
  cells: IWarningEntry[];
  items: IWarningEntry[];
  columns: IWarningEntry[];
  dropped: IWarningEntry[];
  total: number;
}

/**
 * Os avisos da leitura, separados em quatro tipos: células que a coluna
 * recusou, avisos de item, avisos das colunas inferidas e efeitos duplicados.
 */
export function warningGroupsOf(
  report: IImportReport,
  warnings: {
    type: string;
    message: string;
    category?: string;
    item?: string;
  }[]
): IWarningGroups {
  const entry = (w: (typeof warnings)[number]): IWarningEntry => ({
    group: w.category ?? 'Sem categoria',
    title: w.item ?? null,
    message: w.message,
  });
  let cells = warnings.filter((w) => w.type === 'cell-invalid').map(entry);
  // Sem a lista tipada, o relatório ainda traz o texto das células recusadas.
  if (cells.length === 0) {
    cells = report.cellWarnings.map((message) => ({
      group: 'Sem categoria',
      title: null,
      message,
    }));
  }
  const items = warnings
    .filter((w) => w.type !== 'cell-invalid' && w.type !== 'duplicate-effect')
    .map(entry);
  const columns = report.columns.flatMap((c) => [
    ...c.warnings.map((message) => ({
      group: c.name,
      title: null,
      message,
    })),
    ...c.columns.flatMap((col) =>
      col.warnings.map((message) => ({
        group: c.name,
        title: col.label,
        message,
      }))
    ),
  ]);
  const dropped = report.droppedEffects.map((id) => ({
    group: 'Efeitos',
    title: id,
    message: 'duplicado no t280; só uma definição é usada.',
  }));
  return {
    cells,
    items,
    columns,
    dropped,
    total: cells.length + items.length + columns.length + dropped.length,
  };
}
