/**
 * Infere as colunas (`columnDefs`) de uma categoria a partir da tabela do
 * fórum: o cabeçalho conhecido liga a coluna a um campo do sistema (papel), o
 * resto vira coluna própria com o tipo lido dos dados. Puro (sem mongoose nem
 * I/O): roda no cliente, no importador e nos testes. `npm run test:item-infer`.
 *
 * Regra de ouro: o papel só vale se os dados servem a ele ("Disponibilidade"
 * em palavras não é o papel numérico em %). Quando o dado não serve, a coluna
 * fica própria e o motivo vai para o relatório, para o narrador ver na prévia.
 *
 * As células que chegam aqui (`cells`/`extra` do importador) são texto cru:
 * converter "20 unidades" em número (`packSize`), "4 kg" em 4 etc. fica para o
 * importador da fase 1; esta camada só define as colunas.
 */

import {
  MAX_COLUMNS,
  MAX_LABEL,
  MAX_OPTION,
  MAX_OPTIONS,
  MAX_TEXT,
  ROLE_TABLE,
  TIER_LETTERS,
  decode,
  flagsFor,
  generateColumnId,
  headerScopeOf,
  nameColumnIndex,
  norm,
  parseNumber,
  roleOfHeader,
  type ColumnRole,
  type HeaderScope,
  type ColumnType,
  type IColumnDef,
} from './itemColumns';
import { EMPTY_CELL, parsePrice, parseTier } from './itemCellParse';

export interface IInferCell {
  text: string;
  // URL do `<img>` da célula, quando há.
  img?: string;
}

export interface IColumnReport {
  // `null`: a coluna passou do limite e não foi criada.
  id: string | null;
  label: string;
  role: ColumnRole | null;
  roleWhy: string;
  type: ColumnType;
  typeWhy: string;
  // Células com dado / linhas da tabela.
  coverage: { filled: number; total: number };
  // Até 3 valores distintos, para a prévia.
  samples: string[];
  warnings: string[];
}

export interface IInferResult {
  defs: IColumnDef[];
  report: IColumnReport[];
}

/** Ajuste por cabeçalho (chave: `norm(cabeçalho)`), para casos conhecidos. */
export interface IColumnOverride {
  role?: ColumnRole | null;
  type?: ColumnType;
  label?: string;
}

export interface IInferOptions {
  overrides?: Record<string, IColumnOverride>;
  // Linhas das categorias irmãs (mesmo cabeçalho): o tipo, o papel e as opções
  // de cada coluna saem da tabela e das irmãs juntas, iguais em todas.
  siblings?: IInferCell[][][];
  // Opções das colunas "select" de mesmo rótulo (chave: `norm(cabeçalho)`) em
  // outras tabelas do tópico: uma coluna com um valor só, contido nelas, herda.
  inheritOptions?: Record<string, string[]>;
  // Força o formato do cabeçalho (o CSV é sempre v2, sem exigir "Imagem").
  // Sem isso, vale `headerScopeOf`.
  scope?: HeaderScope;
  // Coluna do nome escolhida de fora (o CSV). Sem isso, `nameColumnIndex`.
  nameAt?: number;
}

// ─── Casos conhecidos por tópico ───────────────────────────────────────────
// O ponto de extensão: casos em que o cabeçalho do fórum não diz o papel que
// o dado tem. Um por linha; o importador só consulta `overridesFor`.

const TOPIC_OVERRIDES: readonly {
  topic: string;
  kind: string;
  overrides: Record<string, IColumnOverride>;
}[] = [
  // Kits: a coluna "Conteúdo" guarda o texto na descrição do item.
  {
    topic: 't24',
    kind: 'kit',
    overrides: { conteudo: { role: 'description', type: 'longtext' } },
  },
];

export const overridesFor = (
  topic: string,
  kind: string
): Record<string, IColumnOverride> | undefined =>
  TOPIC_OVERRIDES.find((o) => o.topic === topic && o.kind === kind)?.overrides;

/**
 * Grimórios (t53): o item é o livro e a tabela do fórum é a lista de feitiços
 * dentro dele, então as colunas não vêm dos cabeçalhos da tabela.
 */
export function fixedColumnDefs(
  topic: string,
  kind: string
): IColumnDef[] | null {
  if (topic !== 't53' || kind !== 'grimoire') return null;
  const def = (
    id: string,
    label: string,
    role: ColumnRole,
    type: ColumnType,
    extra: Partial<IColumnDef> = {}
  ): IColumnDef => ({
    id,
    label,
    role,
    type,
    required: role === 'name',
    ...flagsFor(type),
    ...extra,
  });
  return [
    def('nome', 'Nome', 'name', 'text'),
    def('preco', 'Preço', 'price', 'gil', { searchable: false }),
    def('feiticos', 'Feitiços', 'contents', 'longtext'),
  ];
}

// ─── Leitura dos dados de uma coluna ───────────────────────────────────────

const MAX_SELECT_VALUES = 8;
// Lista = os valores se repetem de verdade: em média 2 linhas por valor, ou
// poucos valores (até este número) com alguma repetição.
const FEW_VALUES = 3;
const MIN_AVG_REPEAT = 2;
const MAX_SELECT_LENGTH = 40;
const NUMBER_UNITS = ['g', 'kg'];

const collator = new Intl.Collator('pt-BR');
/** Ordem total e estável: alfabética em pt-BR, depois pela comparação crua. */
const byText = (a: string, b: string): number =>
  collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);

/**
 * "limitada" e "Limitada" são a mesma opção: vale a grafia mais frequente e,
 * no empate, a primeira na ordem alfabética. As opções saem em ordem
 * alfabética, qualquer que seja a ordem das linhas.
 */
function unifyCase(values: string[]): {
  options: string[];
  merged: string[];
} {
  const groups = new Map<string, Map<string, number>>();
  for (const v of values) {
    const key = v.toLowerCase();
    const spellings = groups.get(key) ?? new Map<string, number>();
    spellings.set(v, (spellings.get(v) ?? 0) + 1);
    groups.set(key, spellings);
  }
  const options: string[] = [];
  const merged: string[] = [];
  for (const spellings of groups.values()) {
    const ranked = [...spellings.entries()].sort(
      (a, b) => b[1] - a[1] || byText(a[0], b[0])
    );
    const best = ranked[0][0];
    options.push(best);
    for (const [spelling] of ranked.slice(1)) {
      merged.push(`"${spelling}" → "${best}"`);
    }
  }
  return { options: options.sort(byText), merged: merged.sort(byText) };
}

/** A opção da lista que casa com o valor, sem olhar caixa; `null` se não há. */
export const matchOption = (
  options: readonly string[],
  value: string
): string | null => {
  const wanted = value.trim().toLowerCase();
  return options.find((o) => o.toLowerCase() === wanted) ?? null;
};

const distinctOf = (texts: string[]): string[] => [...new Set(texts)];

interface IUnitNumbers {
  unit: string | null;
}

/** Todas as células são número, ou número + a MESMA unidade ("4 kg"). */
function numbersOf(texts: string[]): IUnitNumbers | null {
  if (texts.every((t) => parseNumber(t) !== null)) return { unit: null };
  let unit: string | null = null;
  for (const t of texts) {
    const m = t.match(/^(-?[\d.,]+)\s*([a-z]+)$/i);
    if (!m || parseNumber(m[1]) === null) return null;
    const u = m[2].toLowerCase();
    if (!NUMBER_UNITS.includes(u)) return null;
    if (unit !== null && unit !== u) return null;
    unit = u;
  }
  return unit ? { unit } : null;
}

/** "20 unidades": número + palavra, a mesma em todas as células. */
function packOf(texts: string[]): string | null {
  let unit: string | null = null;
  for (const t of texts) {
    const m = t.match(/^(\d+)\s+(\p{L}+)$/u);
    if (!m) return null;
    const u = m[2].toLowerCase();
    if (unit !== null && unit !== u) return null;
    unit = u;
  }
  return unit && unit.length <= 12 ? unit : null;
}

const isImageCell = (c: IInferCell): boolean =>
  !!c.img && EMPTY_CELL.test(c.text);

interface IData {
  texts: string[];
  total: number;
  filled: number;
  withImage: number;
  // Quantas categorias irmãs entraram na leitura (0 = só a própria tabela).
  pooled: number;
  // Opções herdadas de colunas de mesmo rótulo no tópico (ver `IInferOptions`).
  inherit?: string[];
}

const readData = (cells: IInferCell[], pooled = 0): IData => {
  const texts = cells
    .map((c) => c.text.replace(/\s+/g, ' ').trim())
    .filter((t) => !EMPTY_CELL.test(t));
  return {
    texts,
    total: cells.length,
    filled: texts.length,
    withImage: cells.filter(isImageCell).length,
    pooled,
  };
};

const short = (text: string, max = 60): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

interface IChoice {
  role: ColumnRole | null;
  roleWhy: string;
  type: ColumnType;
  typeWhy: string;
  options?: string[];
  unit?: string;
  warnings: string[];
}

/** O tipo pelos dados, na ordem: número, lista, texto, texto longo. */
function typeFromData(data: IData): Omit<IChoice, 'role' | 'roleWhy'> {
  const { texts } = data;
  if (texts.length === 0) {
    return {
      type: 'text',
      typeWhy: 'Sem dados na tabela: texto.',
      warnings: [],
    };
  }
  const nums = numbersOf(texts);
  if (nums) {
    return {
      type: 'number',
      typeWhy: nums.unit
        ? `Todos os valores são número em ${nums.unit}.`
        : 'Todos os valores são números.',
      ...(nums.unit ? { unit: nums.unit } : {}),
      warnings: [],
    };
  }
  const distinct = distinctOf(texts);
  const { options, merged } = unifyCase(texts);
  const noDigits = distinct.every((t) => !/\d/.test(t));
  const shortValues = distinct.every(
    (t) => t.length <= MAX_SELECT_LENGTH && !/[.;:!?]/.test(t)
  );
  // Lista só com repetição real: uma opção sozinha não é escolha, e valores
  // todos diferentes são texto ("Compatibilidade": 5 valores em 5 linhas).
  const repeats =
    texts.length >= MIN_AVG_REPEAT * options.length ||
    (options.length <= FEW_VALUES && texts.length > options.length);
  if (
    noDigits &&
    shortValues &&
    options.length >= 2 &&
    options.length <= MAX_SELECT_VALUES &&
    options.length <= MAX_OPTIONS &&
    repeats &&
    options.every((o) => o.length <= MAX_OPTION)
  ) {
    return {
      type: 'select',
      typeWhy: `${options.length} valores diferentes que se repetem, sem números: lista de opções${
        data.pooled ? ` (juntando ${data.pooled} categorias irmãs)` : ''
      }.`,
      options,
      warnings: merged.length
        ? [`Maiúsculas e minúsculas unificadas: ${merged.join(', ')}.`]
        : [],
    };
  }
  // Um valor só, contido nas opções da mesma coluna em outras tabelas do
  // tópico: é a mesma lista ("Disponibilidade" de Munições: só "Convencional").
  if (
    data.inherit &&
    options.length === 1 &&
    texts.every((t) => matchOption(data.inherit as string[], t))
  ) {
    return {
      type: 'select',
      typeWhy: `Um valor só, mas a coluna de mesmo nome em outras tabelas do tópico é lista: herdou as ${data.inherit.length} opções.`,
      options: data.inherit,
      warnings: [],
    };
  }
  const tooLong = texts.some((t) => t.length > MAX_TEXT);
  return {
    type: tooLong ? 'longtext' : 'text',
    typeWhy: tooLong
      ? `Há valores com mais de ${MAX_TEXT} caracteres: texto longo.`
      : 'Valores livres: texto.',
    warnings: [],
  };
}

/** Escolhe papel e tipo de uma coluna; o papel só vale se o dado serve. */
function choose(
  wanted: ColumnRole | null,
  wantedWhy: string,
  data: IData
): IChoice {
  const own = (why: string): IChoice => ({
    role: null,
    roleWhy: why,
    ...typeFromData(data),
  });
  const kept = (
    role: ColumnRole,
    type: ColumnType,
    typeWhy: string,
    extra: Partial<IChoice> = {}
  ): IChoice => ({
    role,
    roleWhy: wantedWhy,
    type,
    typeWhy,
    warnings: [],
    ...extra,
  });
  if (!wanted) return own('Cabeçalho sem campo do sistema: coluna própria.');
  const { texts } = data;
  const empty = texts.length === 0 && data.withImage === 0;

  switch (wanted) {
    case 'name':
      return kept('name', 'text', 'O nome é sempre texto.');
    case 'image':
      // Células vazias valem (há categorias do mesmo tópico só com imagem
      // faltando); só texto no lugar da imagem tira o papel.
      if (texts.length === 0) {
        return kept('image', 'text', 'Guarda o endereço da imagem da linha.');
      }
      return own(
        'O cabeçalho diz imagem, mas as células não são só uma imagem: coluna própria.'
      );
    case 'price':
      if (
        !empty &&
        texts.length &&
        texts.every((t) => parsePrice(t) !== null)
      ) {
        return kept('price', 'gil', 'Todos os valores são preços em gil.');
      }
      return own(
        'O cabeçalho diz preço, mas nem todos os valores são gil: coluna própria.'
      );
    case 'tier': {
      if (texts.length && texts.every((t) => /^[FEDCBAS]$/i.test(t))) {
        return kept('tier', 'select', 'Letras F a S: lista fixa de tiers.', {
          options: [...TIER_LETTERS] as string[],
        });
      }
      if (
        texts.length &&
        texts.every((t) => /^\d+$/.test(t) && parseTier(t) !== null)
      ) {
        return kept('tier', 'number', 'Rank numérico (1 a 8).');
      }
      return own(
        'O cabeçalho diz rank, mas os valores não são letras F–S nem 1–8: coluna própria.'
      );
    }
    case 'availability':
      if (
        texts.length &&
        texts.every((t) => {
          const n = parseNumber(t.replace(/\s*%$/, ''));
          return n !== null && n >= 0 && n <= 100;
        })
      ) {
        return kept('availability', 'number', 'Percentuais de 0 a 100.', {
          unit: '%',
        });
      }
      return own(
        'O papel de disponibilidade é numérico (%), e os valores são outros: coluna própria.'
      );
    case 'packSize': {
      const unit = texts.length ? packOf(texts) : null;
      if (unit) {
        return kept('packSize', 'number', `Número com a unidade "${unit}".`, {
          unit,
        });
      }
      return own(
        'O cabeçalho diz quantidade, mas os valores não são número + unidade: coluna própria.'
      );
    }
    case 'effects':
    case 'description':
    case 'contents':
      return kept(wanted, 'longtext', 'Texto longo, como o campo do sistema.');
    default: {
      // damage, ac, target, properties, range: texto.
      const types = ROLE_TABLE[wanted].types;
      const tooLong = texts.some((t) => t.length > MAX_TEXT);
      if (tooLong && !types.includes('longtext')) {
        return own(
          `Há valores com mais de ${MAX_TEXT} caracteres, e este papel só aceita texto curto: coluna própria.`
        );
      }
      return kept(
        wanted,
        tooLong ? 'longtext' : 'text',
        tooLong ? 'Há valores longos: texto longo.' : 'Texto.'
      );
    }
  }
}

// ─── Entrada ───────────────────────────────────────────────────────────────

/**
 * As colunas de uma tabela do fórum. `rows[r][c]` é a célula `c` da linha `r`.
 * Os ids saem de `generateColumnId(rótulo)` (iguais às chaves que o importador
 * dá ao `extra`), o rótulo e o cabeçalho do fórum ficam como vieram e a ordem
 * é a da tabela. O resultado sempre passa em `cleanColumnDefs`.
 */
export function inferColumnDefs(
  headers: string[],
  rows: IInferCell[][],
  options: IInferOptions = {}
): IInferResult {
  const scope = options.scope ?? headerScopeOf(headers);
  const nameAt = options.nameAt ?? nameColumnIndex(headers);
  const used = new Set<ColumnRole>();
  const ids = new Set<string>();
  const defs: IColumnDef[] = [];
  const report: IColumnReport[] = [];
  const siblings = options.siblings ?? [];

  // Passando do limite, ficam as primeiras colunas e a do nome, que nunca sai.
  const kept = new Set<number>();
  for (let i = 0; i < headers.length && kept.size < MAX_COLUMNS; i += 1) {
    kept.add(i);
  }
  let nameMoved = false;
  if (nameAt < headers.length && !kept.has(nameAt)) {
    kept.delete(Math.max(...kept));
    kept.add(nameAt);
    nameMoved = true;
  }

  headers.forEach((header, index) => {
    const label = (
      decode(header).replace(/\s+/g, ' ').trim() || `Coluna ${index + 1}`
    )
      .slice(0, MAX_LABEL)
      .trim();
    const cells = rows.map((r) => r[index] ?? { text: '' });
    const own = readData(cells);
    const inherit = options.inheritOptions?.[norm(header)];
    // As decisões (papel, tipo, opções) leem a tabela e as irmãs juntas.
    const pooledData = siblings.length
      ? readData(
          [
            ...cells,
            ...siblings.flatMap((rs) =>
              rs.map((r) => r[index] ?? { text: '' })
            ),
          ],
          siblings.length
        )
      : own;
    const data = inherit ? { ...pooledData, inherit } : pooledData;

    if (!kept.has(index)) {
      report.push({
        id: null,
        label,
        role: null,
        roleWhy: 'Coluna além do limite.',
        type: 'text',
        typeWhy: '',
        coverage: { filled: own.filled, total: own.total },
        samples: [],
        warnings: [`Passou de ${MAX_COLUMNS} colunas: esta não foi criada.`],
      });
      return;
    }

    const override = options.overrides?.[norm(header)];
    let wanted: ColumnRole | null;
    let wantedWhy: string;
    if (index === nameAt) {
      wanted = 'name';
      wantedWhy = 'Coluna do nome do item.';
    } else if (override && override.role !== undefined) {
      wanted = override.role;
      wantedWhy = 'Papel definido para este caso conhecido.';
    } else {
      const byHeader = roleOfHeader(header, scope);
      wanted = byHeader === 'name' ? null : byHeader;
      wantedWhy = wanted
        ? `Cabeçalho "${label}" reconhecido como ${wanted}.`
        : '';
    }
    let skipped = '';
    if (wanted && used.has(wanted)) {
      skipped = `O papel ${wanted} já está em outra coluna: coluna própria.`;
      wanted = null;
    }

    let choice = choose(wanted, wantedWhy, data);
    if (skipped) choice = { ...choice, roleWhy: skipped };
    if (override?.type && choice.role === null) {
      choice = {
        ...choice,
        type: override.type,
        typeWhy: 'Tipo definido para este caso conhecido.',
      };
    }
    if (choice.role) used.add(choice.role);

    const id = generateColumnId(label, ids);
    ids.add(id);
    const type = choice.type;
    const def: IColumnDef = {
      id,
      label: override?.label ?? label,
      role: choice.role,
      type,
      required: choice.role === 'name',
      ...flagsFor(type),
    };
    if (choice.role === 'price') def.searchable = false;
    if (choice.role === 'image') {
      def.sortable = false;
      def.searchable = false;
    }
    if (type === 'select' && choice.options) def.options = choice.options;
    if (type === 'number' && choice.unit) def.unit = choice.unit;
    const origin = header.trim().slice(0, MAX_LABEL).trim();
    if (origin) def.forumHeader = origin;
    defs.push(def);

    const samples = distinctOf(
      own.texts.length
        ? own.texts
        : cells.filter(isImageCell).map((c) => c.img as string)
    )
      .slice(0, 3)
      .map((t) => short(t));
    const filled = own.filled + own.withImage;
    report.push({
      id,
      label: def.label,
      role: choice.role,
      roleWhy: choice.roleWhy,
      type,
      typeWhy: choice.typeWhy,
      coverage: { filled, total: own.total },
      samples,
      warnings: [
        ...choice.warnings,
        ...(nameMoved && index === nameAt
          ? [
              `A coluna do nome estava além de ${MAX_COLUMNS} colunas: entrou no lugar da última.`,
            ]
          : []),
      ],
    });
  });

  return { defs, report };
}

/**
 * Infere várias tabelas de uma vez: as de mesmo cabeçalho (comparado por
 * `norm`) são irmãs e leem os dados juntas, então cada coluna sai com o mesmo
 * papel, tipo e opções em todas. O resultado vem na ordem de `tables`.
 */
export function inferColumnDefsAcross(
  tables: { headers: string[]; rows: IInferCell[][] }[],
  options: IInferOptions = {}
): IInferResult[] {
  const key = (headers: string[]) => headers.map(norm).join('\u0000');
  const first = tables.map((table, at) => {
    const wanted = key(table.headers);
    const siblings = tables
      .filter((other, i) => i !== at && key(other.headers) === wanted)
      .map((other) => other.rows);
    return {
      siblings: [...(options.siblings ?? []), ...siblings],
      result: inferColumnDefs(table.headers, table.rows, {
        ...options,
        siblings: [...(options.siblings ?? []), ...siblings],
      }),
    };
  });

  // Segundo passe: as listas por rótulo (`norm`), juntando as opções de todas
  // as colunas "select" do tópico com o mesmo rótulo.
  const lists = new Map<string, string[]>();
  tables.forEach((table, at) => {
    first[at].result.defs.forEach((def) => {
      if (def.type !== 'select' || !def.options) return;
      const label = norm(def.forumHeader ?? def.label);
      lists.set(label, [...(lists.get(label) ?? []), ...def.options]);
    });
  });
  const inheritOptions: Record<string, string[]> = {};
  for (const [label, all] of lists) {
    const seen = new Map<string, string>();
    for (const o of all)
      if (!seen.has(o.toLowerCase())) seen.set(o.toLowerCase(), o);
    inheritOptions[label] = [...seen.values()].sort(byText);
  }

  return tables.map((table, at) =>
    inferColumnDefs(table.headers, table.rows, {
      ...options,
      siblings: first[at].siblings,
      inheritOptions,
    })
  );
}

/**
 * As linhas que `inferColumnDefs` espera, a partir dos itens lidos pelo
 * importador (`cells` por coluna e as imagens da linha na coluna de imagem).
 */
export function inferRowsOf(
  headers: readonly string[],
  items: readonly { cells?: string[]; images?: string[] }[]
): IInferCell[][] {
  const imageAt = headers.findIndex((h) =>
    ROLE_TABLE.image.headers.includes(norm(h))
  );
  return items.map((item) =>
    headers.map((_, c) => {
      const text = item.cells?.[c] ?? '';
      return c === imageAt && item.images?.[0]
        ? { text, img: item.images[0] }
        : { text };
    })
  );
}
