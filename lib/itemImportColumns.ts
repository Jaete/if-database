/**
 * Colunas no importador das lojas (fase 1): planeja as `columnDefs` de cada
 * categoria do formato novo e monta o `extra` de cada item a partir das
 * células cruas. Puro (sem mongoose nem I/O): o serviço de importação só liga
 * isto ao banco. `npm run test:item-import`.
 *
 * Só as tabelas do formato novo (as que têm coluna de imagem) recebem colunas
 * inferidas; as legadas continuam derivadas de `columns` (`columnDefsOf`).
 */

import type {
  IItemCategory,
  IItemWarning,
  IParsedItem,
} from '../services/itemTopic.service';
import {
  V2_ONLY_ROLES,
  cleanColumnDefs,
  cleanCells,
  headerScopeOf,
  parseNumber,
  type CellValue,
  type ColumnRole,
  type ColumnType,
  type IColumnDef,
} from './itemColumns';
import {
  inferColumnDefsAcross,
  inferRowsOf,
  matchOption,
  overridesFor,
  type IColumnReport,
} from './itemColumnInfer';
import { EMPTY_CELL, parsePrice } from './itemCellParse';

const keyOf = (topic: string, slug: string): string => `${topic}:${slug}`;

export interface IPlannedColumns {
  key: string;
  topic: string;
  name: string;
  itemCount: number;
  defs: IColumnDef[];
  report: IColumnReport[];
  // Coluna do cabeçalho do fórum → definição (`null`: a coluna não foi criada).
  byIndex: (IColumnDef | null)[];
  // O que o inferidor ou a validação avisaram sobre a categoria.
  warnings: string[];
}

/**
 * Papéis cujo valor vive só nos campos tipados do item (preço, tier, dano...):
 * ficam fora do `extra`. Os papéis só do formato novo (alcance, propriedades,
 * quantidade) também espelham o valor no `extra`, porque o app ainda não tem
 * coluna própria para eles; a imagem vai para o ícone.
 */
export const livesInExtra = (def: Pick<IColumnDef, 'role'>): boolean =>
  def.role === null ||
  (V2_ONLY_ROLES.includes(def.role) && def.role !== 'image');

/**
 * As colunas de cada categoria do formato novo. As tabelas de um mesmo tópico
 * são lidas juntas (irmãs de mesmo cabeçalho e opções herdadas por rótulo).
 * Chave do mapa: `<tópico>:<slug>` da categoria.
 */
export function planCategoryColumns(
  categories: readonly IItemCategory[],
  items: readonly IParsedItem[]
): Map<string, IPlannedColumns> {
  const plans = new Map<string, IPlannedColumns>();
  const byTopic = new Map<string, IItemCategory[]>();
  for (const category of categories) {
    if (category.ignored || category.topic === 'app') continue;
    if (headerScopeOf(category.headers) !== 'v2') continue;
    byTopic.set(category.topic, [
      ...(byTopic.get(category.topic) ?? []),
      category,
    ]);
  }

  for (const [topic, group] of byTopic) {
    const tables = group.map((category) => ({
      headers: category.headers,
      rows: inferRowsOf(
        category.headers,
        items.filter(
          (i) => i.topic === topic && i.categorySlug === category.slug
        )
      ),
    }));
    const kinds = new Set(group.map((c) => c.kind));
    const overrides =
      kinds.size === 1 ? overridesFor(topic, group[0].kind) : undefined;
    const results = inferColumnDefsAcross(tables, { overrides });

    group.forEach((category, at) => {
      const { defs, report } = results[at];
      // Os avisos de cada coluna ficam no relatório dela; aqui só os da categoria.
      const warnings: string[] = [];
      const checked = cleanColumnDefs(defs);
      if (!checked.ok) {
        warnings.push(
          `Colunas inferidas não passaram na validação (${checked.errors.join(' ')}): a categoria fica sem colunas próprias.`
        );
      }
      const byId = new Map(defs.map((d) => [d.id, d]));
      plans.set(keyOf(topic, category.slug), {
        key: keyOf(topic, category.slug),
        topic,
        name: category.name,
        itemCount: category.itemCount,
        defs: checked.ok ? checked.defs : [],
        report,
        byIndex: report.map((r) =>
          checked.ok && r.id ? (byId.get(r.id) ?? null) : null
        ),
        warnings,
      });
    });
  }
  return plans;
}

// ─── Células → extra ───────────────────────────────────────────────────────

const NUMBER_WITH_UNIT = /^(-?[\d.,]+)\s*([\p{L}%]+)?$/u;

/** O valor cru da célula, convertido para o tipo da coluna (ou o texto, se não der). */
function convertCell(def: IColumnDef, text: string): CellValue {
  switch (def.type) {
    case 'number': {
      const m = text.match(NUMBER_WITH_UNIT);
      if (!m) return text;
      // "20 unidades" → 20 na coluna com unidade "unidades"; unidade
      // diferente da coluna não é convertida (o aviso sai da validação).
      if (m[2] && m[2].toLowerCase() !== (def.unit ?? '').toLowerCase()) {
        return text;
      }
      return parseNumber(m[1]) ?? text;
    }
    case 'gil':
      return parsePrice(text) ?? text;
    case 'select':
      return matchOption(def.options ?? [], text) ?? text;
    default:
      return text;
  }
}

/**
 * O `extra` do item: células das colunas sem campo tipado, convertidas e
 * saneadas por `cleanCells`. Valor que a coluna recusa fica fora e vira aviso.
 */
export function extraOf(
  plan: IPlannedColumns,
  item: Pick<IParsedItem, 'cells' | 'name' | 'topic' | 'category'>
): { extra: Record<string, CellValue>; warnings: IItemWarning[] } {
  const cells = item.cells ?? [];
  const defs = plan.defs.filter(livesInExtra);
  const raw: Record<string, CellValue> = {};
  plan.byIndex.forEach((def, index) => {
    if (!def || !livesInExtra(def)) return;
    const text = (cells[index] ?? '').replace(/\s+/g, ' ').trim();
    if (EMPTY_CELL.test(text)) return;
    raw[def.id] = convertCell(def, text);
  });
  const cleaned = cleanCells(defs, raw);
  return {
    extra: cleaned.cells,
    warnings: cleaned.errors.map((e) => ({
      type: 'cell-invalid' as const,
      topic: item.topic,
      category: item.category,
      item: item.name,
      message: `${item.name}: ${e.message}`,
    })),
  };
}

/** A categoria tem coluna de imagem: o ícone do item nasce da imagem da linha. */
export const hasImageRole = (plan: IPlannedColumns | undefined): boolean =>
  !!plan?.defs.some((d) => d.role === 'image');

// ─── Relatório ─────────────────────────────────────────────────────────────

export type ColumnsAction =
  // Categoria nova: as colunas inferidas são gravadas.
  | 'create'
  // Existe sem colunas salvas: as inferidas são gravadas.
  | 'write'
  // Existe com colunas salvas: ficam como estão (fase 2 decide a reimportação).
  | 'kept'
  // Sem banco consultado: só o plano.
  | 'plan';

export interface IColumnsReportColumn {
  id: string;
  label: string;
  role: ColumnRole | null;
  type: ColumnType;
  options?: string[];
  unit?: string;
  filled: number;
  total: number;
  warnings: string[];
}

export interface ICategoryColumnsReport {
  key: string;
  topic: string;
  name: string;
  itemCount: number;
  action: ColumnsAction;
  // `kept`: as colunas salvas diferem das inferidas agora.
  differs: boolean;
  columns: IColumnsReportColumn[];
  warnings: string[];
}

export function columnsReportOf(
  plan: IPlannedColumns,
  action: ColumnsAction,
  differs = false
): ICategoryColumnsReport {
  return {
    key: plan.key,
    topic: plan.topic,
    name: plan.name,
    itemCount: plan.itemCount,
    action,
    differs,
    columns: plan.report.flatMap((r) => {
      const def = plan.defs.find((d) => d.id === r.id);
      if (!def) return [];
      return [
        {
          id: def.id,
          label: def.label,
          role: def.role,
          type: def.type,
          ...(def.options ? { options: def.options } : {}),
          ...(def.unit ? { unit: def.unit } : {}),
          filled: r.coverage.filled,
          total: r.coverage.total,
          warnings: r.warnings,
        },
      ];
    }),
    warnings: plan.warnings,
  };
}

const ACTION_TEXT: Record<ColumnsAction, string> = {
  create: 'categoria nova: grava as colunas inferidas',
  write: 'existe sem colunas salvas: grava as inferidas',
  kept: 'já tem colunas salvas: NÃO sobrescreve',
  plan: 'colunas inferidas (banco não consultado)',
};

/** Linhas legíveis da prévia de colunas de uma categoria. */
export function formatColumnsPreview(entry: ICategoryColumnsReport): string[] {
  const lines = [
    `  ${entry.name} — ${entry.itemCount} itens — ${ACTION_TEXT[entry.action]}${
      entry.action === 'kept' && entry.differs
        ? ' (as salvas diferem das inferidas)'
        : ''
    }`,
  ];
  for (const c of entry.columns) {
    const detail = [
      c.role ? `papel ${c.role}` : 'coluna própria',
      c.type,
      c.unit ? `unidade ${c.unit}` : '',
      c.options ? `opções: ${c.options.join(', ')}` : '',
      `${c.filled}/${c.total}`,
    ].filter(Boolean);
    lines.push(`    ${c.label} [${c.id}] → ${detail.join(' · ')}`);
    for (const w of c.warnings) lines.push(`      ! ${w}`);
  }
  for (const w of entry.warnings) lines.push(`    ! ${w}`);
  return lines;
}
