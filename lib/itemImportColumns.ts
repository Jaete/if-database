/**
 * Colunas no importador das lojas (fase 1): planeja as `columnDefs` de cada
 * categoria do formato novo e monta o `extra` de cada item a partir das
 * células cruas. Puro (sem mongoose nem I/O): o serviço de importação só liga
 * isto ao banco. `npm run test:item-import`.
 *
 * Só as tabelas do formato novo (as que têm coluna de imagem) recebem colunas
 * inferidas; as legadas continuam derivadas de `columns` (`columnDefsOf`).
 *
 * Fase 2: na reimportação, as inferidas são cruzadas com as `columnDefs` já
 * salvas (`mergeColumnDefs`/`resolveColumnPlans`): ids salvos preservados e,
 * se a staff editou as colunas, as salvas ficam intactas.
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
  generateColumnId,
  headerScopeOf,
  norm,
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
  // Cabeçalhos da tabela do fórum agora.
  headers: string[];
  // As colunas EFETIVAS: as inferidas, com os ids salvos preservados, ou, com
  // `columnDefs` curado, as salvas intactas (`resolveColumnPlans`).
  defs: IColumnDef[];
  // O que a inferência deu, antes de cruzar com o que o banco já tem.
  inferred: IColumnDef[];
  report: IColumnReport[];
  // Coluna do cabeçalho do fórum → definição efetiva (`null`: sem coluna).
  byIndex: (IColumnDef | null)[];
  // O que o inferidor ou a validação avisaram sobre a categoria.
  warnings: string[];
  action: ColumnsAction;
  diff: IColumnsDiff;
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
        headers: category.headers,
        defs: checked.ok ? checked.defs : [],
        inferred: checked.ok ? checked.defs : [],
        report,
        byIndex: report.map((r) =>
          checked.ok && r.id ? (byId.get(r.id) ?? null) : null
        ),
        warnings,
        action: 'create',
        diff: emptyDiff(),
      });
    });
  }
  return plans;
}

// ─── Mesclagem com as colunas salvas (fase 2) ──────────────────────────────

export type ColumnsAction =
  // Categoria nova: as colunas inferidas são gravadas.
  | 'create'
  // Existe sem colunas salvas: as inferidas são gravadas.
  | 'write'
  // Existe com colunas importadas: as inferidas são gravadas, com os ids salvos
  // preservados (as chaves dos `extra` dos itens não mudam).
  | 'update'
  // Existe com colunas importadas e nada mudou.
  | 'unchanged'
  // `columnDefs` curado (ou sem inferência): as salvas ficam intactas.
  | 'kept';

export interface IColumnsDiff {
  // Cabeçalho novo no fórum que ficou sem coluna (nova no fórum, não adicionada).
  added: string[];
  // Coluna salva que veio do fórum (`forumHeader`) e não tem mais cabeçalho.
  missing: { id: string; label: string; forumHeader: string }[];
  // Coluna salva cujo tipo difere do que a inferência dá agora.
  typeMismatch: {
    id: string;
    label: string;
    stored: ColumnType;
    inferred: ColumnType;
  }[];
  // `update`: id inferido → id salvo que foi mantido (ou id novo desambiguado).
  renamedIds?: { from: string; to: string }[];
}

export const emptyDiff = (): IColumnsDiff => ({
  added: [],
  missing: [],
  typeMismatch: [],
});

export interface IMergeColumnsInput {
  inferred: readonly IColumnDef[];
  // `columnDefs` gravados na categoria (ausente/vazio: nenhum).
  stored: readonly IColumnDef[] | undefined | null;
  // `columnDefs` está em `curatedFields`: a staff editou as colunas.
  curated: boolean;
  // Cabeçalhos da importação anterior (`columns` da categoria gravada).
  previousHeaders: readonly string[];
  // Cabeçalhos do fórum agora.
  headers: readonly string[];
}

export interface IMergeColumnsResult {
  action: Exclude<ColumnsAction, 'create'>;
  // As colunas efetivas (o que fica gravado na categoria depois da importação).
  defs: IColumnDef[];
  // Id inferido → id efetivo (só as colunas que têm correspondente).
  idOf: Map<string, string>;
  diff: IColumnsDiff;
}

const canonical = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') {
    const source = v as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(source)
        .sort()
        .filter((k) => source[k] !== undefined)
        .map((k) => [k, canonical(source[k])])
    );
  }
  return v;
};
const sameValue = (a: unknown, b: unknown): boolean =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/**
 * Casa cada coluna inferida com uma salva, sem repetir: primeiro pelo
 * cabeçalho do fórum, depois pelo rótulo e por fim pelo papel. Cada passe vale
 * para todas antes do seguinte, para uma não roubar a correspondente de outra.
 */
function matchDefs(
  inferred: readonly IColumnDef[],
  stored: readonly IColumnDef[]
): Map<number, IColumnDef> {
  const out = new Map<number, IColumnDef>();
  const used = new Set<IColumnDef>();
  const pass = (same: (a: IColumnDef, b: IColumnDef) => boolean) => {
    inferred.forEach((inf, at) => {
      if (out.has(at)) return;
      const hit = stored.find((s) => !used.has(s) && same(inf, s));
      if (hit) {
        out.set(at, hit);
        used.add(hit);
      }
    });
  };
  pass(
    (a, b) =>
      !!a.forumHeader &&
      !!b.forumHeader &&
      norm(a.forumHeader) === norm(b.forumHeader)
  );
  pass((a, b) => !!norm(a.label) && norm(a.label) === norm(b.label));
  pass((a, b) => a.role !== null && a.role === b.role);
  return out;
}

/**
 * Decide as colunas de uma categoria do formato novo na reimportação.
 *
 * - Sem salvas: as inferidas.
 * - Salvas que vieram do import (`columnDefs` não curado): as inferidas, com o
 *   id de cada uma trocado pelo da salva que ela casa (as chaves dos `extra`
 *   continuam valendo); coluna nova ganha id novo e único.
 * - `columnDefs` curado: as salvas ficam como estão; o diff conta o que o
 *   fórum tem de novo (`added`), o que sumiu (`missing`) e tipos divergentes.
 *   Cabeçalho que já existia na importação anterior e não tem coluna foi
 *   removido pela staff: não volta e não avisa.
 */
export function mergeColumnDefs(
  input: IMergeColumnsInput
): IMergeColumnsResult {
  const { inferred, curated } = input;
  const stored = input.stored ?? [];
  const idOf = new Map<string, string>();
  if (!stored.length) {
    for (const d of inferred) idOf.set(d.id, d.id);
    return {
      action: 'write',
      defs: [...inferred],
      idOf,
      diff: emptyDiff(),
    };
  }

  const matches = matchDefs(inferred, stored);
  const matchedStored = new Set(matches.values());
  const missing = stored
    .filter((s) => s.forumHeader && !matchedStored.has(s))
    .map((s) => ({
      id: s.id,
      label: s.label,
      forumHeader: s.forumHeader as string,
    }));

  // Sem nenhuma coluna inferida (validação falhou) não há o que mesclar.
  if (curated || !inferred.length) {
    const previous = new Set(input.previousHeaders.map(norm));
    const storedHeaders = new Set(
      stored.flatMap((s) => [norm(s.forumHeader ?? ''), norm(s.label)])
    );
    for (const [at, s] of matches) {
      idOf.set(inferred[at].id, s.id);
      if (inferred[at].forumHeader) {
        storedHeaders.add(norm(inferred[at].forumHeader as string));
      }
    }
    const added: string[] = [];
    const seen = new Set<string>();
    for (const header of input.headers) {
      const n = norm(header);
      if (!n || seen.has(n)) continue;
      seen.add(n);
      if (previous.has(n) || storedHeaders.has(n)) continue;
      added.push(header.trim());
    }
    const typeMismatch = [...matches]
      .filter(([at, s]) => inferred[at].type !== s.type)
      .map(([at, s]) => ({
        id: s.id,
        label: s.label,
        stored: s.type,
        inferred: inferred[at].type,
      }));
    return {
      action: 'kept',
      defs: [...stored],
      idOf,
      diff: { added, missing, typeMismatch },
    };
  }

  const taken = new Set(stored.map((s) => s.id));
  const renamedIds: { from: string; to: string }[] = [];
  const defs = inferred.map((inf, at): IColumnDef => {
    const hit = matches.get(at);
    let id: string;
    if (hit) id = hit.id;
    else if (taken.has(inf.id)) id = generateColumnId(inf.id, taken);
    else id = inf.id;
    taken.add(id);
    idOf.set(inf.id, id);
    if (id !== inf.id) renamedIds.push({ from: inf.id, to: id });
    return { ...inf, id };
  });
  return {
    action: sameValue(defs, stored) ? 'unchanged' : 'update',
    defs,
    idOf,
    diff: {
      added: [],
      missing,
      typeMismatch: [],
      ...(renamedIds.length ? { renamedIds } : {}),
    },
  };
}

/** O que a importação sabe de uma categoria que já existe no banco. */
export interface IStoredCategory {
  columnDefs?: readonly IColumnDef[] | null;
  // Cabeçalhos da importação anterior.
  columns?: readonly string[];
  curatedFields?: readonly string[];
}

/**
 * Cruza o plano inferido de cada categoria com o que o banco já tem: as colunas
 * efetivas (`defs`/`byIndex`), a ação e o diff. Categoria ausente de `stored`
 * é nova (`create`).
 */
export function resolveColumnPlans(
  plans: ReadonlyMap<string, IPlannedColumns>,
  stored: ReadonlyMap<string, IStoredCategory>
): Map<string, IPlannedColumns> {
  const out = new Map<string, IPlannedColumns>();
  for (const [key, plan] of plans) {
    const doc = stored.get(key);
    if (!doc) {
      out.set(key, { ...plan, action: 'create', diff: emptyDiff() });
      continue;
    }
    const merged = mergeColumnDefs({
      inferred: plan.inferred,
      stored: doc.columnDefs as IColumnDef[] | undefined,
      curated: (doc.curatedFields ?? []).includes('columnDefs'),
      previousHeaders: doc.columns ?? [],
      headers: plan.headers,
    });
    const byId = new Map(merged.defs.map((d) => [d.id, d]));
    out.set(key, {
      ...plan,
      defs: merged.defs,
      byIndex: plan.byIndex.map((def) => {
        const id = def ? merged.idOf.get(def.id) : undefined;
        return (id && byId.get(id)) || null;
      }),
      action: merged.action,
      diff: merged.diff,
    });
  }
  return out;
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

export interface IExtraBuilt {
  // Só as células válidas do fórum (o que um item novo grava).
  extra: Record<string, CellValue>;
  warnings: IItemWarning[];
  // Chaves que o fórum produz neste item (colunas mapeadas e que vivem no
  // `extra`), com ou sem valor: a mesclagem apaga as vazias e preserva o resto.
  keys: string[];
  // Dessas, as células que a coluna recusou (a mesclagem mantém o valor atual).
  invalid: string[];
}

/**
 * O `extra` do item: células das colunas sem campo tipado, convertidas pelo
 * tipo da coluna efetiva e saneadas por `cleanCells`. Valor que a coluna
 * recusa fica fora e vira aviso.
 */
export function extraOf(
  plan: IPlannedColumns,
  item: Pick<IParsedItem, 'cells' | 'name' | 'topic' | 'category'>
): IExtraBuilt {
  const cells = item.cells ?? [];
  const defs: IColumnDef[] = [];
  const raw: Record<string, CellValue> = {};
  plan.byIndex.forEach((def, index) => {
    if (!def || !livesInExtra(def) || defs.includes(def)) return;
    defs.push(def);
    const text = (cells[index] ?? '').replace(/\s+/g, ' ').trim();
    if (EMPTY_CELL.test(text)) return;
    raw[def.id] = convertCell(def, text);
  });
  const cleaned = cleanCells(defs, raw);
  return {
    extra: cleaned.cells,
    keys: defs.map((d) => d.id),
    invalid: [...new Set(cleaned.errors.map((e) => e.columnId))],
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

/**
 * O `extra` de um item existente, chave a chave. Parte do gravado; para cada
 * chave que o fórum produz: curada (`extra.<id>`, ou o legado `extra`, que
 * congela tudo) fica; célula vazia no fórum apaga a chave; válida grava o valor
 * do fórum; inválida mantém o atual. O que o fórum não produz (coluna criada no
 * app, coluna que sumiu do fórum) fica como está. `blocked`: a curadoria
 * segurou alguma diferença vinda do fórum.
 */
export function mergeExtra(
  current: unknown,
  forum: Record<string, unknown>,
  produced: { keys: string[]; invalid: string[] },
  curated: ReadonlySet<string>
): { extra: Record<string, unknown>; blocked: boolean } {
  const extra: Record<string, unknown> = {
    ...((current as Record<string, unknown> | null | undefined) ?? {}),
  };
  const frozen = curated.has('extra');
  const invalid = new Set(produced.invalid);
  let blocked = false;
  for (const key of produced.keys) {
    const has = Object.hasOwn(forum, key);
    if (invalid.has(key) && !has) continue;
    const want = has ? forum[key] : undefined;
    const differs =
      want === undefined
        ? Object.hasOwn(extra, key)
        : !sameValue(extra[key], want);
    if (!differs) continue;
    if (frozen || curated.has(`extra.${key}`)) {
      blocked = true;
      continue;
    }
    if (want === undefined) delete extra[key];
    else extra[key] = want;
  }
  return { extra, blocked };
}

// ─── Relatório ─────────────────────────────────────────────────────────────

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
  // `kept`: o que o fórum tem de diferente das colunas salvas; nas demais
  // ações, `missing` e `renamedIds` dizem o que a mesclagem fez.
  diff: IColumnsDiff;
  // As colunas efetivas (as que ficam gravadas depois da importação).
  columns: IColumnsReportColumn[];
  warnings: string[];
}

export function columnsReportOf(
  plan: IPlannedColumns,
  action: ColumnsAction = plan.action,
  diff: IColumnsDiff = plan.diff
): ICategoryColumnsReport {
  return {
    key: plan.key,
    topic: plan.topic,
    name: plan.name,
    itemCount: plan.itemCount,
    action,
    diff,
    columns: plan.defs.map((def) => {
      const at = plan.byIndex.findIndex((d) => d?.id === def.id);
      const r = at >= 0 ? plan.report[at] : undefined;
      return {
        id: def.id,
        label: def.label,
        role: def.role,
        type: def.type,
        ...(def.options ? { options: def.options } : {}),
        ...(def.unit ? { unit: def.unit } : {}),
        filled: r?.coverage.filled ?? 0,
        total: r?.coverage.total ?? plan.itemCount,
        warnings: r?.warnings ?? [],
      };
    }),
    warnings: plan.warnings,
  };
}

const ACTION_TEXT: Record<ColumnsAction, string> = {
  create: 'categoria nova: grava as colunas inferidas',
  write: 'existe sem colunas salvas: grava as inferidas',
  update: 'atualiza as colunas importadas (ids salvos mantidos)',
  unchanged: 'colunas importadas sem mudança',
  kept: 'colunas editadas no app: NÃO sobrescreve',
};

/** Linhas legíveis da prévia de colunas de uma categoria. */
export function formatColumnsPreview(
  entry: ICategoryColumnsReport,
  note?: string
): string[] {
  const lines = [
    `  ${entry.name} — ${entry.itemCount} itens — ${note ?? ACTION_TEXT[entry.action]}`,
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
  const { added, missing, typeMismatch, renamedIds } = entry.diff;
  for (const h of added) {
    lines.push(`    + "${h}": nova no fórum, não adicionada`);
  }
  for (const m of missing) {
    lines.push(
      `    - ${m.label} [${m.id}]: o cabeçalho "${m.forumHeader}" sumiu do fórum`
    );
  }
  for (const t of typeMismatch) {
    lines.push(
      `    ~ ${t.label} [${t.id}]: salva como ${t.stored}, o fórum indica ${t.inferred}`
    );
  }
  for (const r of renamedIds ?? []) {
    lines.push(`    # id ${r.from} → ${r.to}`);
  }
  for (const w of entry.warnings) lines.push(`    ! ${w}`);
  return lines;
}
