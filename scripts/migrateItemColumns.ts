import 'dotenv/config';
import { connectDB, disconnectDB } from '../lib/db';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import ItemModel from '../db/items/items';
import type { IItemCategoryDoc } from '../db/itemCategories/itemCategory.d';
import type { IItemDoc } from '../db/items/item.d';
import {
  COLUMN_ROLES,
  MAX_COLUMNS,
  TIER_LETTERS,
  cleanColumnDefs,
  columnChangeImpact,
  columnDefsOf,
  generateColumnId,
  roleOfHeader,
  type ColumnRole,
  type IColumnDef,
} from '../lib/itemColumns';

/**
 * Grava `columnDefs` nas categorias de item que ainda não as têm.
 *
 *   npx tsx ./scripts/migrateItemColumns.ts                  # dry-run (padrão)
 *   npx tsx ./scripts/migrateItemColumns.ts --apply          # grava as derivadas
 *   npx tsx ./scripts/migrateItemColumns.ts --apply --with-proposals
 *
 * Sem `--apply` é só leitura. Com `--apply` grava `columnDefs` apenas em
 * categoria que ainda NÃO tem; nunca altera itens nem `columns`; rodar de novo
 * não muda nada. `--with-proposals` (exige `--apply`) troca as colunas
 * derivadas das 4 categorias de PROPOSALS pelas colunas propostas; sem a flag
 * elas só aparecem no preview.
 */

type Item = Pick<
  IItemDoc,
  | 'categoryId'
  | 'name'
  | 'tier'
  | 'price'
  | 'availability'
  | 'weapon'
  | 'armor'
  | 'effects'
  | 'effectText'
  | 'target'
  | 'description'
  | 'contents'
  | 'extra'
>;
type Category = IItemCategoryDoc & { _id: unknown };

// ─── Valores do item ───────────────────────────────────────────────────────

const isBlank = (v: unknown): boolean =>
  v === undefined ||
  v === null ||
  (typeof v === 'string' && !v.trim()) ||
  (Array.isArray(v) && v.length === 0);

/** O valor do campo tipado que o papel preenche, ou `undefined`. */
function roleValue(item: Item, role: ColumnRole): unknown {
  switch (role) {
    case 'name':
      return item.name;
    case 'tier':
      return item.tier;
    case 'price':
      return item.price;
    case 'availability':
      return item.availability;
    case 'damage':
      return item.weapon?.damage?.raw;
    case 'ac':
      return item.armor?.raw;
    case 'effects':
      return item.effects?.length ? item.effects : item.effectText;
    case 'target':
      return item.target;
    case 'description':
      return item.description;
    case 'contents':
      return item.contents;
  }
}

/** Itens em que a coluna tem valor (campo tipado, se tem papel; senão `extra`). */
const withValue = (def: IColumnDef, items: Item[]): Item[] =>
  items.filter((item) =>
    def.role
      ? !isBlank(roleValue(item, def.role))
      : !isBlank((item.extra ?? {})[def.id])
  );

// ─── Análise de uma categoria ──────────────────────────────────────────────

interface IAnalysis {
  defs: IColumnDef[];
  divergences: string[];
  orphans: string[];
}

function analyse(category: Category, items: Item[]): IAnalysis {
  const defs = columnDefsOf(category);
  const divergences: string[] = [];
  const headers = category.columns ?? [];

  if (headers.length > MAX_COLUMNS) {
    divergences.push(`${headers.length} cabeçalhos: passa de ${MAX_COLUMNS}.`);
  }
  const checked = cleanColumnDefs(defs);
  if (!checked.ok) divergences.push(...checked.errors);

  headers.forEach((header, i) => {
    if (!header.trim()) divergences.push(`Cabeçalho ${i + 1} vazio.`);
    const def = defs[i];
    const found = i === 0 ? 'name' : roleOfHeader(header);
    // A "name" header outside the name column is a plain extra column.
    const wanted = found === 'name' && i !== 0 ? null : found;
    if (def && wanted && def.role !== wanted) {
      divergences.push(
        `"${header}": papel ${wanted} já usado, ficou sem papel.`
      );
    }
  });
  const labels = defs.map((d) => d.label.toLowerCase());
  if (new Set(labels).size !== labels.length) {
    divergences.push('Rótulos repetidos.');
  }
  for (const def of defs) {
    if (!items.length || withValue(def, items).length) continue;
    divergences.push(
      def.role
        ? `"${def.label}" (${def.role}) sem dado em nenhum item.`
        : `"${def.label}" sem dado em nenhum item.`
    );
  }

  const orphans: string[] = [];
  const roles = new Set(defs.map((d) => d.role));
  for (const role of COLUMN_ROLES) {
    if (roles.has(role)) continue;
    const n = items.filter((i) => !isBlank(roleValue(i, role))).length;
    if (n)
      orphans.push(`campo ${role}: ${n}/${items.length} itens, sem coluna`);
  }
  const known = new Set(defs.filter((d) => d.role === null).map((d) => d.id));
  const keys = new Map<string, number>();
  for (const item of items) {
    for (const key of Object.keys(item.extra ?? {})) {
      if (!known.has(key)) keys.set(key, (keys.get(key) ?? 0) + 1);
    }
  }
  for (const [key, n] of keys) {
    orphans.push(`extra.${key}: ${n}/${items.length} itens, sem coluna`);
  }
  return { defs, divergences, orphans };
}

// ─── Propostas de mapeamento (só com --with-proposals) ─────────────────────

interface IProposal {
  key: string;
  title: string;
  // O que se propõe e por quê.
  choice: string;
  build: (derived: IColumnDef[], items: Item[]) => IColumnDef[];
  // Chaves de `extra` que são marcador do importador, não dado.
  ignoredExtra?: string[];
}

type Partial_ = Partial<IColumnDef> &
  Pick<IColumnDef, 'label' | 'role' | 'type'>;

/** Completa uma coluna nova com id único e os padrões de `cleanColumnDefs`. */
function newDef(defs: IColumnDef[], spec: Partial_): IColumnDef {
  const id = generateColumnId(
    spec.label,
    defs.map((d) => d.id)
  );
  const result = cleanColumnDefs([{ id, ...spec }], { requireName: false });
  if (!result.ok) throw new Error(result.errors.join(' '));
  return result.defs[0];
}

const insertAt = (defs: IColumnDef[], at: number, ...add: IColumnDef[]) => [
  ...defs.slice(0, at),
  ...add,
  ...defs.slice(at),
];

/** Valores distintos de `extra[id]`, ou `null` se passam de `max`. */
function distinctExtra(items: Item[], id: string, max: number) {
  const values = new Set<string>();
  for (const item of items) {
    const v = (item.extra ?? {})[id];
    if (!isBlank(v)) values.add(String(v));
  }
  return values.size && values.size <= max ? [...values].sort() : null;
}

const PROPOSALS: IProposal[] = [
  {
    key: 't53:grimorios-livro-de-magia',
    title: 'Grimórios (t53)',
    choice:
      'Acrescenta "Preço" (papel price) em vez de reaproveitar "Custo de Mana": ' +
      'o dado é em gil (500) e o rótulo de mana enganaria. "Custo de Mana" fica ' +
      'sem papel e oculto da tabela (0 itens com valor). Acrescenta "Feitiços" ' +
      '(papel contents). `extra.formatoTabela` é marcador do importador: ignorada.',
    ignoredExtra: ['formatoTabela'],
    build: (derived) => {
      const mana = derived.findIndex((d) => d.id === 'custoDeMana');
      const at = mana === -1 ? derived.length : mana;
      const price = newDef(derived, {
        label: 'Preço',
        role: 'price',
        type: 'gil',
        searchable: false,
      });
      const contents = newDef([...derived, price], {
        label: 'Feitiços',
        role: 'contents',
        type: 'longtext',
      });
      return insertAt(derived, at, price, contents).map((d) =>
        d.id === 'custoDeMana' ? { ...d, table: false } : d
      );
    },
  },
  {
    key: 't17:armas-de-fogo-antigas-e-modernas',
    title: 'Armas de fogo (t17)',
    choice:
      'Acrescenta "Tier" (papel tier, opcional) depois do nome; "Tiros" vira ' +
      'number; "Categoria" vira select com os valores reais (até 8); "Alcance" ' +
      'continua text (é medida com sufixo "m").',
    build: (derived, items) => {
      const tier = newDef(derived, {
        label: 'Tier',
        role: 'tier',
        type: 'select',
        options: [...TIER_LETTERS],
      });
      const options = distinctExtra(items, 'categoria', 8);
      return insertAt(
        derived.map((d) => {
          if (d.id === 'tiros') {
            return {
              ...d,
              type: 'number' as const,
              filterable: false,
              searchable: false,
            };
          }
          if (d.id === 'categoria' && options) {
            return {
              ...d,
              type: 'select' as const,
              options,
              filterable: true,
              searchable: true,
            };
          }
          return d;
        }),
        1,
        tier
      );
    },
  },
  {
    key: 't24:kits',
    title: 'Kits (t24)',
    choice:
      'Mapeia a coluna "Conteúdo" ao papel description (o texto real está em ' +
      '`description`, 14/14; `contents` está vazio). Não acrescenta coluna.',
    build: (derived) =>
      derived.map((d) =>
        d.id === 'conteudo' ? { ...d, role: 'description' as const } : d
      ),
  },
  {
    key: 'app:itens-de-evento',
    title: 'Itens de evento (app)',
    choice:
      'Acrescenta "Descrição" (papel description). Nome continua obrigatório e ' +
      'Preço opcional (o item não tem preço).',
    build: (derived) => [
      ...derived,
      newDef(derived, {
        label: 'Descrição',
        role: 'description',
        type: 'longtext',
      }),
    ],
  },
];

// ─── Saída ─────────────────────────────────────────────────────────────────

const describe = (d: IColumnDef): string =>
  `${d.label} (${d.role ?? 'extra'}/${d.type}${d.required ? '/obrig.' : ''}${d.table ? '' : '/oculta'})`;

const pad = (text: string, n: number) =>
  text.length >= n ? text : text + ' '.repeat(n - text.length);

function showProposal(
  proposal: IProposal,
  category: Category | undefined,
  items: Item[],
  analysis: IAnalysis | undefined
): IColumnDef[] | null {
  console.log(`\n### ${proposal.title}  [${proposal.key}]`);
  if (!category || !analysis) {
    console.log('  categoria não encontrada: proposta ignorada.');
    return null;
  }
  console.log(`  Escolha: ${proposal.choice}`);
  const after = proposal.build(analysis.defs, items);
  const checked = cleanColumnDefs(after);
  if (!checked.ok) {
    console.log(`  INVÁLIDA: ${checked.errors.join(' ')}`);
    return null;
  }
  console.log(`  ANTES : ${analysis.defs.map(describe).join(' | ')}`);
  console.log(`  DEPOIS: ${checked.defs.map(describe).join(' | ')}`);

  const before = new Map(analysis.defs.map((d) => [d.id, d]));
  const gained = new Set<Item>();
  for (const def of checked.defs) {
    const old = before.get(def.id);
    if (old && old.role === def.role) continue;
    const have = withValue(def, items);
    have.forEach((i) => gained.add(i));
    console.log(
      `  + coluna visível "${def.label}": ${have.length}/${items.length} itens com valor`
    );
  }
  console.log(
    `  Itens que ganham coluna visível: ${gained.size}/${items.length}`
  );
  for (const key of proposal.ignoredExtra ?? []) {
    const n = items.filter((i) => key in (i.extra ?? {})).length;
    console.log(
      `  extra.${key}: ignorada (${n} itens; marcador do importador)`
    );
  }
  const impact = columnChangeImpact(
    analysis.defs,
    checked.defs,
    items.map((i) => i.extra ?? {})
  );
  for (const t of impact.typeChanges) {
    console.log(
      `  tipo "${t.label}" ${t.from} -> ${t.to}: ${t.converted} convertem, ` +
        `${t.lost} perdem, ${t.empty} vazios (os itens não são alterados)`
    );
  }
  return checked.defs;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has('--apply');
  const withProposals = args.has('--with-proposals');
  for (const arg of args) {
    if (!['--apply', '--with-proposals'].includes(arg)) {
      console.error(`Opção desconhecida: ${arg}`);
      process.exit(1);
    }
  }
  if (withProposals && !apply) {
    console.error('--with-proposals só vale junto de --apply.');
    process.exit(1);
  }

  await connectDB();
  const categories = await ItemCategoryModel.find({})
    .select('-__v')
    .sort({ topic: 1, name: 1 })
    .lean<Category[]>();
  const allItems = await ItemModel.find({})
    .select(
      'categoryId name tier price availability weapon armor effects effectText target description contents extra'
    )
    .lean<Item[]>();
  const itemsOf = new Map<string, Item[]>();
  for (const item of allItems) {
    const k = String(item.categoryId);
    itemsOf.set(k, [...(itemsOf.get(k) ?? []), item]);
  }

  const hasDefs = (c: Category) =>
    Array.isArray(c.columnDefs) && c.columnDefs.length > 0;
  const pending = categories.filter((c) => !hasDefs(c));
  const analysed = new Map<string, IAnalysis>();
  for (const c of pending) {
    analysed.set(c.key, analyse(c, itemsOf.get(String(c._id)) ?? []));
  }

  console.log(
    `Categorias: ${categories.length} (${pending.length} sem columnDefs, ` +
      `${categories.length - pending.length} já com). Itens: ${allItems.length}.`
  );
  console.log(
    apply ? 'MODO: --apply (grava)' : 'MODO: dry-run (nada será gravado)'
  );
  console.log('\n## Colunas derivadas por categoria');
  console.log(
    `${pad('key', 40)} ${pad('nome', 28)} ${pad('itens', 5)} colunas (papel/tipo)`
  );
  for (const c of pending) {
    const a = analysed.get(c.key)!;
    const n = (itemsOf.get(String(c._id)) ?? []).length;
    console.log(
      `${pad(c.key, 40)} ${pad(c.name.slice(0, 28), 28)} ${pad(String(n), 5)} ${a.defs
        .map(describe)
        .join(' | ')}`
    );
  }

  console.log('\n## Divergências e dados órfãos');
  let noted = 0;
  for (const c of pending) {
    const a = analysed.get(c.key)!;
    if (!a.divergences.length && !a.orphans.length) continue;
    noted += 1;
    console.log(`\n${c.key}  (${c.name})`);
    a.divergences.forEach((d) => console.log(`  divergência: ${d}`));
    a.orphans.forEach((o) => console.log(`  órfão: ${o}`));
  }
  if (!noted) console.log('Nenhuma.');

  console.log('\n## Propostas de mapeamento (NÃO aplicadas por padrão)');
  const proposed = new Map<string, IColumnDef[]>();
  for (const proposal of PROPOSALS) {
    const category = categories.find((c) => c.key === proposal.key);
    const defs = showProposal(
      proposal,
      category && !hasDefs(category) ? category : undefined,
      category ? (itemsOf.get(String(category._id)) ?? []) : [],
      analysed.get(proposal.key)
    );
    if (defs) proposed.set(proposal.key, defs);
  }

  if (!apply) {
    console.log(
      `\nDry-run: nada gravado. ${pending.length} categorias receberiam ` +
        `columnDefs (${proposed.size} com proposta, só com --apply --with-proposals).`
    );
    await disconnectDB();
    return;
  }

  let written = 0;
  let skipped = 0;
  for (const c of pending) {
    const defs =
      (withProposals ? proposed.get(c.key) : undefined) ??
      analysed.get(c.key)!.defs;
    const checked = cleanColumnDefs(defs);
    if (!checked.ok) {
      console.log(`PULADA ${c.key}: ${checked.errors.join(' ')}`);
      skipped += 1;
      continue;
    }
    // O filtro garante que nunca sobrescreve `columnDefs` já gravado.
    const res = await ItemCategoryModel.updateOne(
      { key: c.key, columnDefs: { $exists: false } },
      { $set: { columnDefs: checked.defs } }
    );
    if (res.modifiedCount) written += 1;
    else skipped += 1;
  }
  console.log(
    `\n--apply: ${written} categorias gravadas, ${skipped} puladas ` +
      `(já tinham columnDefs ou inválidas).`
  );
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error);
  await disconnectDB();
  process.exit(1);
});
