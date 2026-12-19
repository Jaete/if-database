/**
 * Colunas das categorias de item: definição, validação, coerção de células e
 * impacto de mudanças. Puro (sem mongoose nem I/O): roda no cliente e no
 * servidor. `npm run test:item-columns`.
 *
 * Cada coluna tem um id estável (a chave do dado em `item.extra`) e um papel
 * opcional que a liga a um campo tipado do item (nome, tier, preço...). Os
 * cabeçalhos legados do fórum (`category.columns`) viram colunas por derivação.
 */

// ─── Utilidades de texto do importador ─────────────────────────────────────
// Moradas aqui para o módulo continuar puro; `itemTopic.service` reexporta.

export function decode(text: string): string {
  return text
    .replace(/&nbsp;|&#8195;|&#8194;|&ensp;|&emsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCharCode(Number(code))
    )
    .replace(/&amp;/g, '&');
}

export const fold = (text: string): string =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Chave de comparação: sem acento, sem pontuação, espaços colapsados. */
export const norm = (text: string): string =>
  fold(decode(text))
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const camelCase = (text: string): string =>
  norm(text)
    .split(' ')
    .filter(Boolean)
    .map((word, i) => (i === 0 ? word : word[0].toUpperCase() + word.slice(1)))
    .join('');

/** Chave que o importador dá à coluna extra (`extra.alcanceExtra`). */
export const columnKey = camelCase;

// ─── Tipos ─────────────────────────────────────────────────────────────────

export type ColumnRole =
  | 'name'
  | 'tier'
  | 'price'
  | 'availability'
  | 'damage'
  | 'ac'
  | 'effects'
  | 'target'
  | 'description'
  | 'contents'
  | 'image'
  | 'properties'
  | 'range'
  | 'packSize';

export type ColumnType =
  'text' | 'longtext' | 'number' | 'gil' | 'select' | 'bool';

export type CellValue = string | number | boolean;

export interface IColumnDef {
  // Chave estável do dado (`item.extra[id]`); não muda ao renomear o rótulo.
  id: string;
  label: string;
  role: ColumnRole | null;
  type: ColumnType;
  options?: string[];
  required: boolean;
  table: boolean;
  sortable: boolean;
  filterable: boolean;
  searchable: boolean;
  width?: number;
  // Só em colunas `number` ("m", "kg").
  unit?: string;
  // Só em colunas `text`: o valor é um link.
  asLink?: boolean;
  // Cabeçalho original do fórum, quando a coluna veio dele.
  forumHeader?: string;
}

export interface ICellError {
  columnId: string;
  message: string;
}

// ─── Limites ───────────────────────────────────────────────────────────────

export const COLUMN_ID_PATTERN = /^[a-z][a-zA-Z0-9]{0,39}$/;
export const MAX_COLUMNS = 30;
export const MAX_LABEL = 60;
export const MAX_OPTIONS = 50;
export const MAX_OPTION = 60;
export const MAX_UNIT = 12;
export const MAX_WIDTH = 2000;
export const MAX_TEXT = 300;
export const MAX_LONGTEXT = 4000;

export const COLUMN_ROLES: readonly ColumnRole[] = [
  'name',
  'tier',
  'price',
  'availability',
  'damage',
  'ac',
  'effects',
  'target',
  'description',
  'contents',
  'image',
  'properties',
  'range',
  'packSize',
];

/**
 * Papéis que só valem em tabelas do formato novo do fórum (as que têm coluna
 * de imagem): nas tabelas legadas "Alcance" é uma coluna extra, como sempre.
 */
export const V2_ONLY_ROLES: readonly ColumnRole[] = [
  'image',
  'properties',
  'range',
  'packSize',
];

/**
 * Papéis que o construtor de colunas oferece em "Ligar a um campo do sistema".
 * Os papéis só do formato novo (`V2_ONLY_ROLES`) ainda não têm campo no
 * editor do item nem coluna na tabela: valem para validação, inferência e
 * importação, mas o construtor só os mostra (travados) quando já existem.
 */
export const BUILDER_ROLES: readonly ColumnRole[] = COLUMN_ROLES.filter(
  (role) => !V2_ONLY_ROLES.includes(role)
);

export const COLUMN_TYPES: readonly ColumnType[] = [
  'text',
  'longtext',
  'number',
  'gil',
  'select',
  'bool',
];

// Names inherited from Object.prototype would read back as functions from a
// plain object, so they are never valid column ids or `extra` keys.
const FORBIDDEN_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
  ...Object.getOwnPropertyNames(Object.prototype),
]);

/** Chave que nunca pode ser id de coluna nem chave de `extra`/células. */
export const isForbiddenKey = (key: string): boolean =>
  FORBIDDEN_KEYS.has(key) || key.includes('$') || key.includes('.');

// ─── Papéis ────────────────────────────────────────────────────────────────

export const TIER_LETTERS = ['F', 'E', 'D', 'C', 'B', 'A', 'S'] as const;

interface IRoleEntry {
  // Campo tipado do item que o papel preenche (o `Field` do importador).
  field: string;
  // Cabeçalhos do fórum (`norm`) que reconhecem o papel.
  headers: string[];
  types: ColumnType[];
}

/**
 * Papel ↔ campo do item ↔ cabeçalhos do fórum. Une `HEADER_FIELDS` do
 * importador (que deriva desta tabela). `name` também vale pela primeira
 * coluna que não é imagem quando nenhum cabeçalho o reconhece.
 */
export const ROLE_TABLE: Record<ColumnRole, IRoleEntry> = {
  name: {
    field: 'name',
    headers: ['nome', 'equipamento', 'item', 'tipo', 'kit', 'feitico'],
    types: ['text'],
  },
  tier: {
    field: 'tier',
    headers: ['tier', 'rank'],
    types: ['select', 'number'],
  },
  price: {
    field: 'price',
    headers: ['custo', 'preco', 'preco gil', 'valor'],
    types: ['gil'],
  },
  availability: {
    field: 'availability',
    headers: ['dispon', 'disponibilidade'],
    types: ['select', 'text', 'number'],
  },
  damage: { field: 'damage', headers: ['dano'], types: ['text', 'longtext'] },
  ac: { field: 'ac', headers: ['ca'], types: ['text', 'longtext'] },
  effects: {
    field: 'effect',
    headers: ['habilidade', 'habilidades', 'notas', 'efeito'],
    types: ['text', 'longtext'],
  },
  target: { field: 'target', headers: ['alvo'], types: ['text', 'longtext'] },
  description: {
    field: 'description',
    headers: ['descricao'],
    types: ['text', 'longtext'],
  },
  contents: {
    field: 'contents',
    headers: ['conteudo'],
    types: ['text', 'longtext'],
  },
  image: { field: 'icon', headers: ['imagem'], types: ['text'] },
  properties: {
    field: 'properties',
    headers: ['empunhadura e propriedades', 'empunhadura', 'propriedades'],
    types: ['text', 'longtext'],
  },
  range: { field: 'range', headers: ['alcance'], types: ['text'] },
  packSize: { field: 'packSize', headers: ['quantidade'], types: ['number'] },
};

export type HeaderScope = 'legacy' | 'v2';

const isImageHeader = (label: string): boolean =>
  ROLE_TABLE.image.headers.includes(norm(label));

/** `v2` quando algum cabeçalho é a coluna de imagem. */
export const headerScopeOf = (headers: readonly string[]): HeaderScope =>
  headers.some(isImageHeader) ? 'v2' : 'legacy';

/** Papel que um cabeçalho do fórum reconhece (`null` = coluna extra). */
export function roleOfHeader(
  label: string,
  scope: HeaderScope = 'legacy'
): ColumnRole | null {
  const key = norm(label);
  for (const role of COLUMN_ROLES) {
    if (scope === 'legacy' && V2_ONLY_ROLES.includes(role)) continue;
    if (ROLE_TABLE[role].headers.includes(key)) return role;
  }
  return null;
}

/**
 * Índice da coluna de nome. No formato legado é sempre a primeira. No novo
 * (com coluna de imagem) é a do primeiro cabeçalho que o reconhece ("Nome",
 * "Equipamento", "Tipo"...), senão a primeira que não é imagem.
 */
export function nameColumnIndex(headers: readonly string[]): number {
  if (headerScopeOf(headers) === 'legacy') return 0;
  const named = headers.findIndex(
    (h) => !isImageHeader(h) && ROLE_TABLE.name.headers.includes(norm(h))
  );
  if (named !== -1) return named;
  const first = headers.findIndex((h) => !isImageHeader(h));
  return first === -1 ? 0 : first;
}

// ─── Padrões por tipo ──────────────────────────────────────────────────────

export const flagsFor = (
  type: ColumnType
): Pick<IColumnDef, 'table' | 'sortable' | 'filterable' | 'searchable'> => ({
  table: true,
  sortable: type !== 'longtext',
  filterable: type === 'select' || type === 'bool',
  searchable: type === 'text' || type === 'longtext' || type === 'select',
});

const makeDef = (
  id: string,
  label: string,
  role: ColumnRole | null,
  type: ColumnType,
  extra: Partial<IColumnDef> = {}
): IColumnDef => ({
  id,
  label,
  role,
  type,
  required: false,
  ...flagsFor(type),
  ...extra,
});

/** Colunas de uma categoria nova: "Nome" e "Preço". */
export function defaultNewCategoryDefs(): IColumnDef[] {
  return [
    makeDef('nome', 'Nome', 'name', 'text', { required: true }),
    makeDef('preco', 'Preço', 'price', 'gil', { searchable: false }),
  ];
}

// ─── Ids ───────────────────────────────────────────────────────────────────

/**
 * Id estável a partir do rótulo (camelCase), único entre `existingIds`, válido
 * pelo padrão e nunca uma chave proibida.
 */
export function generateColumnId(
  label: string,
  existingIds: Iterable<string> = []
): string {
  const taken = new Set(existingIds);
  let base = columnKey(label);
  if (!base) base = 'coluna';
  else if (!/^[a-z]/.test(base))
    base = `col${base[0].toUpperCase()}${base.slice(1)}`;
  base = base.slice(0, 36);
  if (isForbiddenKey(base)) base = `${base}Col`;

  let id = base;
  for (
    let n = 2;
    taken.has(id) || isForbiddenKey(id) || !COLUMN_ID_PATTERN.test(id);
    n += 1
  ) {
    id = `${base}${n}`;
    if (n > 1000) return `coluna${taken.size + 1}`;
  }
  return id;
}

// ─── Derivação das colunas legadas ─────────────────────────────────────────

const tierOptions = () => [...TIER_LETTERS] as string[];

function deriveDef(
  header: string,
  index: number,
  nameIndex: number,
  scope: HeaderScope,
  usedRoles: Set<ColumnRole>,
  ids: Set<string>
): IColumnDef {
  const label = (
    decode(header).replace(/\s+/g, ' ').trim() || `Coluna ${index + 1}`
  )
    .slice(0, MAX_LABEL)
    .trim();
  const header60 = header.trim().slice(0, MAX_LABEL).trim();
  // Sem a chave quando não há cabeçalho: `cleanColumnDefs` exige 1 a 60.
  const origin: Partial<IColumnDef> = header60 ? { forumHeader: header60 } : {};
  // O nome é a coluna que o cabeçalho diz ou, sem isso, a primeira que não é
  // imagem (no legado, sempre a primeira), qualquer que seja o título.
  let role: ColumnRole | null =
    index === nameIndex ? 'name' : roleOfHeader(header, scope);
  if (role === 'name' && index !== nameIndex) role = null;
  if (role && usedRoles.has(role)) role = null;
  if (role) usedRoles.add(role);

  const id = generateColumnId(label, ids);
  ids.add(id);

  switch (role) {
    case 'name':
      return makeDef(id, label, role, 'text', {
        required: true,
        ...origin,
      });
    case 'price':
      return makeDef(id, label, role, 'gil', {
        searchable: false,
        ...origin,
      });
    case 'tier':
      return makeDef(id, label, role, 'select', {
        options: tierOptions(),
        ...origin,
      });
    case 'availability':
      return makeDef(id, label, role, 'number', {
        unit: '%',
        ...origin,
      });
    case 'effects':
    case 'description':
    case 'contents':
      return makeDef(id, label, role, 'longtext', origin);
    case 'damage':
    case 'ac':
    case 'target':
    case 'properties':
    case 'range':
      return makeDef(id, label, role, 'text', origin);
    case 'image':
      return makeDef(id, label, role, 'text', {
        sortable: false,
        searchable: false,
        ...origin,
      });
    case 'packSize':
      return makeDef(id, label, role, 'number', origin);
    default:
      return makeDef(id, label, null, 'text', origin);
  }
}

/** Deriva as colunas dos cabeçalhos legados do fórum. */
export function deriveColumnDefs(columns: readonly unknown[]): IColumnDef[] {
  const usedRoles = new Set<ColumnRole>();
  const ids = new Set<string>();
  const headers = columns
    .filter((c): c is string => typeof c === 'string')
    .slice(0, MAX_COLUMNS);
  const scope = headerScopeOf(headers);
  const nameIndex = nameColumnIndex(headers);
  return headers.map((header, i) =>
    deriveDef(header, i, nameIndex, scope, usedRoles, ids)
  );
}

/**
 * As colunas da categoria: `columnDefs` quando existe e é válido, senão
 * derivadas de `columns`. Determinística e nunca lança.
 */
export function columnDefsOf(category: {
  columns?: unknown;
  columnDefs?: unknown;
}): IColumnDef[] {
  try {
    if (Array.isArray(category.columnDefs) && category.columnDefs.length) {
      const cleaned = cleanColumnDefs(category.columnDefs);
      if (cleaned.ok) return cleaned.defs;
    }
    const derived = Array.isArray(category.columns)
      ? deriveColumnDefs(category.columns)
      : [];
    return derived.length ? derived : defaultNewCategoryDefs();
  } catch {
    return defaultNewCategoryDefs();
  }
}

export const canRemoveColumn = (def: Pick<IColumnDef, 'role'>): boolean =>
  def.role === null;

// ─── Validação das definições ──────────────────────────────────────────────

type Raw = Record<string, unknown>;
const isRecord = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);

export type CleanDefsResult =
  { ok: true; defs: IColumnDef[] } | { ok: false; errors: string[] };

/**
 * Saneia `columnDefs`. Não lança: devolve os erros. Com `fromClient`, coluna
 * NOVA com papel de `V2_ONLY_ROLES` é recusada (ainda não há campo para ela no
 * app); a que já está salva (`existing`, mesmo id e mesmo papel) pode voltar
 * inalterada. O importador e a inferência chamam sem `fromClient`.
 */
export function cleanColumnDefs(
  input: unknown,
  opts: {
    requireName?: boolean;
    fromClient?: boolean;
    existing?: readonly IColumnDef[];
  } = {}
): CleanDefsResult {
  const requireName = opts.requireName ?? true;
  const errors: string[] = [];
  if (!Array.isArray(input)) {
    return { ok: false, errors: ['Colunas: formato inválido.'] };
  }
  if (input.length > MAX_COLUMNS) {
    errors.push(`No máximo ${MAX_COLUMNS} colunas.`);
  }
  const defs: IColumnDef[] = [];
  const ids = new Set<string>();
  const roles = new Set<ColumnRole>();

  input.slice(0, MAX_COLUMNS).forEach((raw, index) => {
    const at = `Coluna ${index + 1}`;
    if (!isRecord(raw)) {
      errors.push(`${at}: formato inválido.`);
      return;
    }
    const label = typeof raw.label === 'string' ? raw.label.trim() : '';
    const where = label ? `Coluna "${label}"` : at;
    const problems: string[] = [];
    const bad = (message: string) => problems.push(`${where}: ${message}`);

    if (!label || label.length > MAX_LABEL) {
      bad(`o nome precisa ter de 1 a ${MAX_LABEL} caracteres.`);
    }

    const id = typeof raw.id === 'string' ? raw.id : '';
    if (!COLUMN_ID_PATTERN.test(id)) bad('identificador inválido.');
    else if (isForbiddenKey(id)) bad('identificador não permitido.');
    else if (ids.has(id)) bad('identificador repetido.');

    const type = raw.type as ColumnType;
    if (!COLUMN_TYPES.includes(type)) bad('tipo desconhecido.');

    let role: ColumnRole | null = null;
    if (raw.role !== null && raw.role !== undefined) {
      if (COLUMN_ROLES.includes(raw.role as ColumnRole)) {
        role = raw.role as ColumnRole;
      } else bad('papel desconhecido.');
    }
    if (role) {
      if (
        opts.fromClient &&
        V2_ONLY_ROLES.includes(role) &&
        !opts.existing?.some((d) => d.id === id && d.role === role)
      ) {
        bad('esse campo do sistema ainda não está disponível.');
      }
      if (roles.has(role)) bad('papel já usado por outra coluna.');
      if (
        COLUMN_TYPES.includes(type) &&
        !ROLE_TABLE[role].types.includes(type)
      ) {
        bad(`o tipo "${type}" não serve ao papel "${role}".`);
      }
    }

    const flag = (key: string, fallback: boolean): boolean => {
      const v = raw[key];
      if (v === undefined) return fallback;
      if (typeof v !== 'boolean')
        bad(`"${key}" precisa ser verdadeiro ou falso.`);
      return v === true;
    };
    const defaults = COLUMN_TYPES.includes(type)
      ? flagsFor(type)
      : flagsFor('text');
    const required = flag('required', role === 'name');
    if (role === 'name' && !required) bad('o nome é obrigatório.');
    const def: IColumnDef = {
      id,
      label,
      role,
      type,
      required,
      table: flag('table', defaults.table),
      sortable: flag('sortable', defaults.sortable),
      filterable: flag('filterable', defaults.filterable),
      searchable: flag('searchable', defaults.searchable),
    };

    if (raw.options !== undefined && raw.options !== null) {
      if (type !== 'select') bad('opções só valem para o tipo "select".');
      else if (!Array.isArray(raw.options)) bad('opções: formato inválido.');
      else {
        const options = raw.options.map((o) =>
          typeof o === 'string' ? o.trim() : ''
        );
        if (options.length > MAX_OPTIONS)
          bad(`no máximo ${MAX_OPTIONS} opções.`);
        if (options.some((o) => !o || o.length > MAX_OPTION)) {
          bad(`cada opção precisa ter de 1 a ${MAX_OPTION} caracteres.`);
        }
        if (new Set(options).size !== options.length) bad('opções repetidas.');
        def.options = options;
      }
    }
    if (type === 'select' && !def.options?.length) {
      bad('escolha ao menos uma opção.');
    }

    if (raw.unit !== undefined && raw.unit !== null && raw.unit !== '') {
      const unit = typeof raw.unit === 'string' ? raw.unit.trim() : '';
      if (type !== 'number') bad('unidade só vale para o tipo "number".');
      else if (!unit || unit.length > MAX_UNIT) {
        bad(`a unidade precisa ter de 1 a ${MAX_UNIT} caracteres.`);
      } else def.unit = unit;
    }
    if (raw.asLink !== undefined && raw.asLink !== null) {
      if (typeof raw.asLink !== 'boolean')
        bad('"asLink" precisa ser booleano.');
      else if (raw.asLink && type !== 'text') bad('link só vale para texto.');
      else if (raw.asLink) def.asLink = true;
    }
    if (raw.width !== undefined && raw.width !== null) {
      const w = raw.width;
      if (
        typeof w !== 'number' ||
        !Number.isInteger(w) ||
        w < 1 ||
        w > MAX_WIDTH
      ) {
        bad(`largura precisa ser um inteiro de 1 a ${MAX_WIDTH}.`);
      } else def.width = w;
    }
    if (raw.forumHeader !== undefined && raw.forumHeader !== null) {
      const header =
        typeof raw.forumHeader === 'string' ? raw.forumHeader.trim() : '';
      if (!header || header.length > MAX_LABEL)
        bad('cabeçalho do fórum inválido.');
      else def.forumHeader = header;
    }

    if (problems.length) {
      errors.push(...problems);
      return;
    }
    ids.add(id);
    if (role) roles.add(role);
    defs.push(def);
  });

  if (requireName && !errors.length) {
    const names = defs.filter((d) => d.role === 'name').length;
    if (names !== 1) errors.push('É preciso exatamente uma coluna de nome.');
  }
  return errors.length ? { ok: false, errors } : { ok: true, defs };
}

// ─── Coerção das células ───────────────────────────────────────────────────

const isEmpty = (v: unknown): boolean =>
  v === undefined || v === null || (typeof v === 'string' && !v.trim());

const MAX_NUMBER = 1e12;

/**
 * "1.234,5", "1234,5", "1234.5" ou número → número; `null` se não for.
 * Limite de ±1e12 para qualquer entrada; `-0` vira `0`.
 */
export function parseNumber(v: unknown): number | null {
  let n: number;
  if (typeof v === 'number') n = v;
  else if (typeof v !== 'string') return null;
  else {
    const s = v.trim();
    let normalized: string | null = null;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
      normalized = s.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d+,\d+$/.test(s)) normalized = s.replace(',', '.');
    else if (/^-?\d+(\.\d+)?$/.test(s)) normalized = s;
    if (normalized === null) return null;
    n = Number(normalized);
  }
  if (!Number.isFinite(n) || Math.abs(n) > MAX_NUMBER) return null;
  return n === 0 ? 0 : n;
}

const TRUE_WORDS = new Set(['true', 'sim', 's']);
const FALSE_WORDS = new Set(['false', 'nao', 'não', 'n']);

type Coerced = { ok: true; value: CellValue } | { ok: false; message: string };

const MAX_LINK = 300;
const isSafeLink = (s: string): boolean =>
  s.length <= MAX_LINK &&
  /^https?:\/\/\S+$/i.test(s) &&
  ![...s].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127);
const LINK_MESSAGE = 'Informe um endereço que comece com http:// ou https://.';

/** Converte um valor não vazio para o tipo da coluna. */
function coerceValue(def: IColumnDef, v: unknown): Coerced {
  const no = (message: string): Coerced => ({ ok: false, message });
  switch (def.type) {
    case 'text':
    case 'longtext': {
      if (typeof v === 'number' || typeof v === 'boolean') v = String(v);
      if (typeof v !== 'string') return no('texto inválido.');
      const max = def.type === 'text' ? MAX_TEXT : MAX_LONGTEXT;
      const s = v.trim();
      if (s.length > max) return no(`passa de ${max} caracteres.`);
      // Link: só http(s), sem espaço nem controle (`javascript:` e `data:`
      // virariam um href que executa).
      if (def.asLink && !isSafeLink(s)) {
        return no(LINK_MESSAGE);
      }
      return { ok: true, value: s };
    }
    case 'number':
    case 'gil': {
      const n = parseNumber(v);
      if (n === null) return no('número inválido.');
      if (def.type === 'gil' && (!Number.isInteger(n) || n < 0)) {
        return no('o valor em gil precisa ser um inteiro a partir de 0.');
      }
      return { ok: true, value: n };
    }
    case 'bool': {
      if (typeof v === 'boolean') return { ok: true, value: v };
      const w = typeof v === 'string' ? v.trim().toLowerCase() : '';
      if (TRUE_WORDS.has(w)) return { ok: true, value: true };
      if (FALSE_WORDS.has(w)) return { ok: true, value: false };
      return no('use sim ou não.');
    }
    case 'select': {
      const s = typeof v === 'string' ? v.trim() : '';
      if (!def.options?.includes(s)) return no('opção desconhecida.');
      return { ok: true, value: s };
    }
    default:
      return no('tipo desconhecido.');
  }
}

/**
 * Saneia as células de um item pelas colunas: ignora chaves desconhecidas,
 * rejeita as proibidas, coage por tipo e omite o vazio opcional.
 */
export function cleanCells(
  defs: readonly IColumnDef[],
  cells: unknown
): { cells: Record<string, CellValue>; errors: ICellError[] } {
  const errors: ICellError[] = [];
  if (!isRecord(cells)) {
    return {
      cells: {},
      errors: [{ columnId: '', message: 'Células: formato inválido.' }],
    };
  }
  for (const key of Object.keys(cells)) {
    if (isForbiddenKey(key)) {
      errors.push({ columnId: key, message: 'Chave não permitida.' });
    }
  }
  const entries: [string, CellValue][] = [];
  for (const def of defs) {
    if (isForbiddenKey(def.id)) continue;
    const raw = Object.prototype.hasOwnProperty.call(cells, def.id)
      ? cells[def.id]
      : undefined;
    if (isEmpty(raw)) {
      if (def.required) {
        errors.push({
          columnId: def.id,
          message: `"${def.label}" é obrigatório.`,
        });
      }
      continue;
    }
    const result = coerceValue(def, raw);
    if (result.ok) entries.push([def.id, result.value]);
    else {
      errors.push({
        columnId: def.id,
        message: `"${def.label}": ${result.message}`,
      });
    }
  }
  return { cells: Object.fromEntries(entries), errors };
}

/** Chaves de `extra` que o servidor recusa (para `cleanItemInput`). */
export const forbiddenKeysOf = (obj: Raw): string[] =>
  Object.keys(obj).filter(isForbiddenKey);

// ─── Impacto de mudanças ───────────────────────────────────────────────────

export interface IImpactExample {
  value: string;
  // `null` = o valor se perde na conversão.
  result: CellValue | null;
}

export interface IColumnRemovalImpact {
  id: string;
  label: string;
  role: ColumnRole | null;
  // Itens com valor nessa coluna.
  withData: number;
  // Colunas com papel não saem: só podem ser ocultadas.
  blocked: boolean;
}

export interface IColumnTypeImpact {
  id: string;
  label: string;
  from: ColumnType;
  to: ColumnType;
  converted: number;
  lost: number;
  empty: number;
  examples: IImpactExample[];
}

export interface IColumnChangeImpact {
  removed: IColumnRemovalImpact[];
  typeChanges: IColumnTypeImpact[];
  // Ids cujo papel mudou (o papel fica travado depois de criado).
  roleChanges: string[];
  added: string[];
}

const sameOptions = (a?: string[], b?: string[]): boolean =>
  (a ?? []).join('\u0000') === (b ?? []).join('\u0000');

const EXAMPLE_MAX = 80;

/** Valor de exemplo para a prévia: no máximo 80 caracteres, com '…' se cortar. */
const show = (v: unknown): string => {
  const s = typeof v === 'string' ? v : (JSON.stringify(v) ?? '');
  const chars = Array.from(s);
  return chars.length > EXAMPLE_MAX
    ? `${chars.slice(0, EXAMPLE_MAX - 1).join('')}…`
    : s;
};

/**
 * O que muda para os itens quando as colunas passam de `oldDefs` a `newDefs`.
 * `items` são os mapas de células (id da coluna → valor) de cada item. Não
 * lê nem grava nada.
 */
export function columnChangeImpact(
  oldDefs: readonly IColumnDef[],
  newDefs: readonly IColumnDef[],
  items: readonly Record<string, unknown>[]
): IColumnChangeImpact {
  const newById = new Map(newDefs.map((d) => [d.id, d]));
  const oldIds = new Set(oldDefs.map((d) => d.id));
  const valueOf = (item: Record<string, unknown>, id: string): unknown =>
    Object.prototype.hasOwnProperty.call(item, id) ? item[id] : undefined;

  const impact: IColumnChangeImpact = {
    removed: [],
    typeChanges: [],
    roleChanges: [],
    added: newDefs.filter((d) => !oldIds.has(d.id)).map((d) => d.id),
  };

  for (const old of oldDefs) {
    const next = newById.get(old.id);
    if (!next) {
      impact.removed.push({
        id: old.id,
        label: old.label,
        role: old.role,
        withData: items.filter((i) => !isEmpty(valueOf(i, old.id))).length,
        blocked: !canRemoveColumn(old),
      });
      continue;
    }
    if (next.role !== old.role) impact.roleChanges.push(old.id);

    const typeChanged = next.type !== old.type;
    const optionsChanged =
      next.type === 'select' &&
      old.type === 'select' &&
      !sameOptions(old.options, next.options);
    if (!typeChanged && !optionsChanged) continue;

    const entry: IColumnTypeImpact = {
      id: old.id,
      label: next.label,
      from: old.type,
      to: next.type,
      converted: 0,
      lost: 0,
      empty: 0,
      examples: [],
    };
    for (const item of items) {
      const raw = valueOf(item, old.id);
      if (isEmpty(raw)) {
        entry.empty += 1;
        continue;
      }
      const result = coerceValue(next, raw);
      if (result.ok) entry.converted += 1;
      else entry.lost += 1;
      if (entry.examples.length < 3) {
        entry.examples.push({
          value: show(raw),
          result: result.ok ? result.value : null,
        });
      }
    }
    impact.typeChanges.push(entry);
  }
  return impact;
}
