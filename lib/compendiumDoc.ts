/**
 * The text form of spells and talents, shared by the Markdown batch and the
 * staff form, so a field is written the same way in both.
 *
 * A document is a list of `## Name` entries, each with `Label: value` lines (or
 * a label followed by `- ` items) and `### Block` long texts.
 */
import { spellSlug as slugify } from '../db/l10n/spells';
import type { TCompendiumKind, TRecord } from './compendiumBatch';

interface IField {
  key: string;
  label: string;
  parse: (text: string) => unknown;
  format: (value: unknown) => string;
  /** What an emptied form field stores. */
  empty: unknown;
  kinds?: TCompendiumKind;
  multiline?: boolean;
  options?: { value: string; label: string }[];
}

/** Lower case, no accents: how labels and words are compared. */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const fail = (message: string): never => {
  throw new Error(message);
};

const split = (text: string, by: RegExp) =>
  text
    .split(by)
    .map((part) => part.trim())
    .filter(Boolean);
const lines = (text: string) => split(text, /[;\n]/);
const list = (value: unknown) =>
  (Array.isArray(value) ? value : []) as TRecord[];

type TExtra = Partial<Pick<IField, 'kinds' | 'multiline' | 'options'>>;

const field = (
  key: string,
  label: string,
  parse: IField['parse'],
  format: IField['format'],
  empty: unknown,
  extra: TExtra = {}
): IField => ({ key, label, parse, format, empty, ...extra });

const text = (key: string, label: string, extra?: TExtra) =>
  field(
    key,
    label,
    (v) => v,
    (v) => String(v ?? ''),
    '',
    extra
  );

const words = (key: string, label: string, kinds: TCompendiumKind) =>
  field(
    key,
    label,
    (v) => split(v, /[,;\n]/),
    (v) => (Array.isArray(v) ? v.join(', ') : ''),
    [],
    { kinds }
  );

const yesNo = (key: string, label: string, kinds?: TCompendiumKind) =>
  field(
    key,
    label,
    (v) => {
      const word = fold(v);
      if (word === 'sim') return true;
      if (word === 'nao') return false;
      return fail('escreva "sim" ou "não"');
    },
    (v) => (v === true ? 'sim' : v === false ? 'não' : ''),
    null,
    { kinds }
  );

const integer = (key: string, label: string) =>
  field(
    key,
    label,
    (v) => (/^\d+$/.test(v) ? Number(v) : fail('escreva um número inteiro')),
    (v) => (typeof v === 'number' ? String(v) : ''),
    null,
    { kinds: 'spells' }
  );

// ── Activation ───────────────────────────────────────────

const ACTIONS: Record<string, string[]> = {
  standard: ['padrão', 'ação padrão'],
  bonus: ['bônus', 'ação bônus'],
  reaction: ['reação'],
  movement: ['movimento', 'ação de movimento'],
  full: ['completa', 'ação completa'],
  combined: ['combinada', 'ação combinada'],
  passive: ['passiva'],
  conditional: ['condicional'],
  free: ['livre'],
  narrative: ['narrativa'],
};

const actionOf = (word: string): string =>
  Object.keys(ACTIONS).find((kind) =>
    ACTIONS[kind].some((name) => fold(name) === fold(word))
  ) ?? fail(`ativação desconhecida "${word}"`);

const parseActivation = (part: string) => {
  const [, head, note] = /^([^(]*?)\s*(?:\((.*)\))?$/.exec(part) ?? [];
  const [name, resources] = split(head ?? part, /:/);
  return {
    kind: actionOf(name ?? ''),
    ...(resources ? { resources: split(resources, /\+/).map(actionOf) } : {}),
    ...(note ? { note } : {}),
  };
};

const activations = field(
  'activations',
  'Ativação',
  (v) => split(v, /\s+(?:ou|e)\s+(?![^()]*\))|[;\n]/).map(parseActivation),
  (v) =>
    list(v)
      .map((a) => {
        const resources = (a.resources as string[] | undefined)?.map(
          (r) => ACTIONS[r]?.[0] ?? r
        );
        return (
          (ACTIONS[String(a.kind)]?.[0] ?? String(a.kind)) +
          (resources ? `: ${resources.join(' + ')}` : '') +
          (a.note ? ` (${a.note})` : '')
        );
      })
      .join('; '),
  []
);

// ── Costs, limits, values ────────────────────────────────

const RESOURCES: Record<string, string> = { pm: 'mana', pc: 'chi' };

const parseCost = (part: string) => {
  const match = /^\+?\s*(\d+)\s*(PM|PC)$/i.exec(part);
  return match
    ? {
        text: part,
        amount: Number(match[1]),
        resource: RESOURCES[match[2].toLowerCase()],
      }
    : { text: part };
};
const costText = (v: unknown) => String((v as TRecord | null)?.text ?? '');

const PERIODS: Record<string, string> = {
  'own-turn': 'por turno próprio',
  'own-turn-cycle': 'por ciclo de turno',
  turn: 'por turno',
  round: 'por rodada',
  combat: 'por combate',
  scene: 'por cena',
  'short-or-long-rest': 'por descanso curto ou longo',
  'long-rest': 'por descanso longo',
  'target-per-combat': 'por alvo por combate',
  'target-per-scene': 'por alvo por cena',
  activation: 'por ativação',
  interval: 'por intervalo',
  incorporation: 'por incorporação',
};

const parseLimit = (part: string) => {
  const match =
    /^(\d+)\s*(?:x|vez(?:es)?)?\s+(por .+)$/i.exec(part) ??
    fail(`limite "${part}": escreva como "1 por rodada"`);
  const per = Object.keys(PERIODS).find(
    (key) => fold(PERIODS[key]) === fold(match[2])
  );
  return per
    ? { max: Number(match[1]), per }
    : { max: Number(match[1]), per: 'custom', label: match[2] };
};

const parseValue = (part: string) => {
  const match =
    /^([^=]+?)\s*=\s*(.+)$/.exec(part) ??
    fail(`valor "${part}": escreva como "Dano = 2d6 + INT"`);
  const [, label, formula] = match;
  return {
    id: slugify(label),
    label,
    ...(/^-?\d+(\.\d+)?$/.test(formula)
      ? { value: Number(formula) }
      : { formula }),
  };
};

// ── Requirements and access ──────────────────────────────

const ATTRIBUTES = ['FOR', 'DES', 'CON', 'INT', 'SAB', 'CAR'];
const ATTRIBUTE_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

const parseLeaf = (part: string): TRecord => {
  const level = /^n[ií]vel\s+(\d+)$/i.exec(part);
  if (level) return { kind: 'level', min: Number(level[1]) };
  const attribute = /^(FOR|DES|CON|INT|SAB|CAR)\s+(\d+)\+?$/i.exec(part);
  if (attribute) {
    return {
      kind: 'attribute',
      attribute: ATTRIBUTE_KEYS[ATTRIBUTES.indexOf(attribute[1].toUpperCase())],
      min: Number(attribute[2]),
    };
  }
  const named = /^([^:]+):\s*(.+)$/.exec(part);
  const value = named?.[2] ?? '';
  switch (named && fold(named[1])) {
    case 'talento':
      return { kind: 'talent', slug: slugify(value) };
    case 'pericia':
      return { kind: 'skill', name: value };
    case 'classe': {
      const [, name, at] = /^(.*?)(?:\s+(\d+))?$/.exec(value)!;
      return {
        kind: 'class',
        slug: slugify(name),
        ...(at ? { level: Number(at) } : {}),
      };
    }
    case 'arquetipo':
      return { kind: 'archetype', id: value };
    case 'habilidade':
      return { kind: 'power', id: value };
    case 'raca':
      return { kind: 'race', anyOf: [{ race: value }], mestico: 'dominant' };
    default:
      return { kind: 'text', text: part };
  }
};

const leafText = (node: TRecord): string => {
  switch (node.kind) {
    case 'level':
      return `nível ${node.min}`;
    case 'attribute':
      return `${ATTRIBUTES[ATTRIBUTE_KEYS.indexOf(String(node.attribute))]} ${node.min}`;
    case 'talent':
      return `talento: ${node.slug}`;
    case 'skill':
      return `perícia: ${node.name}`;
    case 'class':
      return `classe: ${node.slug}${node.level ? ` ${node.level}` : ''}`;
    case 'archetype':
      return `arquétipo: ${node.id}`;
    case 'power':
      return `habilidade: ${node.id}`;
    case 'race':
      return `raça: ${list(node.anyOf)
        .map((r) => r.race)
        .join(', ')}`;
    default:
      return String(node.text ?? JSON.stringify(node));
  }
};

/** One line each, all required; " ou " inside a line makes alternatives. */
const requirements = field(
  'requirements',
  'Requisitos',
  (v) => {
    const all = lines(v).map((line) => {
      const any = split(line, /\s+ou\s+/i).map(parseLeaf);
      return any.length > 1 ? { any } : any[0];
    });
    return all.length > 1 ? { all } : all[0];
  },
  (v) => {
    if (!v) return '';
    const node = v as TRecord;
    return (node.all ? list(node.all) : [node])
      .map((item) =>
        item.any ? list(item.any).map(leafText).join(' ou ') : leafText(item)
      )
      .join('\n');
  },
  null,
  { kinds: 'talents', multiline: true }
);

const access = field(
  'access',
  'Classes e arquétipos',
  (v) =>
    lines(v).map((part) => {
      const [name, archetype] = split(part, /\//);
      return {
        classSlug: slugify(name ?? ''),
        ...(archetype ? { archetypeId: archetype } : {}),
      };
    }),
  (v) =>
    list(v)
      .map((a) =>
        a.archetypeId ? `${a.classSlug}/${a.archetypeId}` : a.classSlug
      )
      .join('; '),
  [],
  { kinds: 'spells' }
);

const STATUS = [
  { value: 'draft', label: 'Rascunho' },
  { value: 'published', label: 'Publicado' },
  { value: 'archived', label: 'Arquivado' },
];

export const statusLabel = (status: unknown) =>
  STATUS.find((s) => s.value === status)?.label ?? 'Publicado';

const status = field(
  'status',
  'Estado',
  (v) =>
    STATUS.find((s) => s.value === v || fold(s.label) === fold(v))?.value ??
    fail('use rascunho, publicado ou arquivado'),
  (v) => (v ? String(v) : 'published'),
  'published',
  { options: STATUS }
);

// ── The fields ───────────────────────────────────────────

/** New in 2.0: what the staff form adds to the old one. */
const NEW_FIELDS: IField[] = [
  status,
  text('summary', 'Resumo', { multiline: true }),
  access,
  words('schools', 'Escolas', 'spells'),
  words('elements', 'Elementos', 'spells'),
  words('functions', 'Funções', 'spells'),
  activations,
  field(
    'costs',
    'Custo',
    (v) => lines(v).map(parseCost),
    (v) => list(v).map(costText).join('; '),
    []
  ),
  text('trigger', 'Gatilho'),
  text('duration', 'Duração', { kinds: 'talents' }),
  text('range', 'Alcance', { kinds: 'talents' }),
  field(
    'limits',
    'Limites',
    (v) => lines(v).map(parseLimit),
    (v) =>
      list(v)
        .map((l) => `${l.max} ${l.label ?? PERIODS[String(l.per)] ?? l.per}`)
        .join('; '),
    []
  ),
  text('limitNote', 'Observação do limite'),
  yesNo('concentration', 'Concentração'),
  field(
    'values',
    'Valores',
    (v) => lines(v).map(parseValue),
    (v) =>
      list(v)
        .map((x) => `${x.label} = ${x.formula ?? x.value}`)
        .join('\n'),
    [],
    { multiline: true }
  ),
  requirements,
  field('costIncrease', 'Aumento de recurso', parseCost, costText, null, {
    kinds: 'talents',
  }),
];

/** Fields the old form already has; only the document needs them here. */
const DOC_FIELDS: IField[] = [
  text('slug', 'Slug'),
  integer('circle', 'Círculo'),
  integer('mpCost', 'PM'),
  yesNo('protection', 'Proteção', 'spells'),
  ...(
    [
      ['school', 'Escola'],
      ['classes', 'Classes'],
      ['castingTime', 'Tempo de conjuração'],
      ['range', 'Alcance'],
      ['components', 'Componentes'],
      ['duration', 'Duração'],
      ['target', 'Alvo'],
      ['area', 'Área'],
      ['effect', 'Efeito'],
      ['save', 'Teste de resistência'],
      ['spellResistance', 'Resistência a magia'],
      ['use', 'Uso'],
    ] as const
  ).map(([key, label]) => text(key, label, { kinds: 'spells' })),
  text('image', 'Imagem', { kinds: 'spells' }),
  text('category', 'Categoria', { kinds: 'talents' }),
  text('classSlug', 'Talento da classe', { kinds: 'talents' }),
  text('prerequisites', 'Pré-requisitos', { kinds: 'talents' }),
  text('slotIncrease', 'Aumento de Slot', { kinds: 'talents' }),
  yesNo('stackable', 'Repetível', 'talents'),
  text('description', 'Descrição'),
  text('benefit', 'Benefício', { kinds: 'talents' }),
  text('normal', 'Normal', { kinds: 'talents' }),
  text('special', 'Especial', { kinds: 'talents' }),
  text('sourceUrl', 'Fonte'),
];

const of = (kind: TCompendiumKind, fields: IField[]) =>
  fields.filter((f) => !f.kinds || f.kinds === kind);

// ── Staff form ───────────────────────────────────────────

export const compendiumPromptFields = (
  kind: TCompendiumKind,
  record?: object
) =>
  of(kind, NEW_FIELDS).map((f) => ({
    name: f.key,
    label: f.label,
    required: false,
    type: f.multiline ? ('multiline' as const) : undefined,
    options: f.options,
    initialValue: f.format((record as TRecord | undefined)?.[f.key]),
  }));

/**
 * Only the fields that were changed: what the text cannot express stays as it
 * was imported. Throws with the field name on text it cannot read.
 */
export function compendiumFromPrompt(
  kind: TCompendiumKind,
  values: Record<string, string>,
  record?: object
): TRecord {
  const out: TRecord = {};
  for (const f of of(kind, NEW_FIELDS)) {
    const value = (values[f.key] ?? '').trim();
    const before = f.format((record as TRecord | undefined)?.[f.key]).trim();
    if (value === before) continue;
    try {
      out[f.key] = value ? f.parse(value) : f.empty;
    } catch (error) {
      throw new Error(`${f.label}: ${(error as Error).message}`);
    }
    if (f.key === 'activations') {
      out.activationMode = /\s+e\s+(?![^()]*\))/.test(value) ? 'and' : null;
    }
  }
  return out;
}

// ── Markdown ─────────────────────────────────────────────

export interface IDocResult {
  entries: TRecord[];
  errors: string[];
}

const LABEL_LINE =
  /^(?:[-*]\s+)?(?:\*\*)?([^:*]{1,40}?)(?:\*\*)?\s*:(?:\*\*)?\s*(.*)$/;
const ITEM = /^\s*[-*]\s+(.*)$/;

export function parseCompendiumDoc(
  kind: TCompendiumKind,
  markdown: string
): IDocResult {
  const fields = [...of(kind, NEW_FIELDS), ...of(kind, DOC_FIELDS)];
  const byLabel = new Map(fields.map((f) => [fold(f.label), f]));
  const result: IDocResult = { entries: [], errors: [] };

  let name = '';
  let raw = new Map<IField, string[]>();
  /** The field the next lines belong to: a `###` block or a list. */
  let open: { field: IField; block: boolean } | null = null;

  const problem = (message: string) =>
    result.errors.push(`${name}: ${message}.`);

  const close = () => {
    if (!name) return;
    const entry: TRecord = { name };
    for (const [f, content] of raw) {
      const value = content.join('\n').trim();
      if (!value) continue;
      try {
        entry[f.key] = f.parse(value);
      } catch (error) {
        problem(`${f.label}: ${(error as Error).message}`);
      }
      if (f.key === 'activations' && /\s+e\s+(?![^()]*\))/.test(value)) {
        entry.activationMode = 'and';
      }
    }
    result.entries.push(entry);
  };

  const start = (label: string, block: boolean, value: string) => {
    const f = byLabel.get(fold(label));
    if (!f) {
      problem(`campo desconhecido "${label}"`);
      open = null;
      return;
    }
    if (raw.has(f)) problem(`"${f.label}" aparece duas vezes`);
    raw.set(f, value ? [value] : []);
    open = block || !value ? { field: f, block } : null;
  };

  for (const line of markdown.replace(/^﻿/, '').split(/\r?\n/)) {
    const entry = /^##\s+(.+?)\s*$/.exec(line);
    if (entry) {
      close();
      name = entry[1];
      raw = new Map();
      open = null;
      continue;
    }
    // Title and preamble.
    if (!name) continue;

    const heading = /^###\s+(.+?)\s*$/.exec(line);
    if (heading) {
      start(heading[1], true, '');
      continue;
    }
    const current = open as { field: IField; block: boolean } | null;
    if (current?.block) {
      raw.get(current.field)!.push(line);
      continue;
    }
    if (!line.trim() || /^(?:-{3,}|\*{3,})$/.test(line.trim())) continue;

    const labelled = LABEL_LINE.exec(line.trim());
    const item = ITEM.exec(line);
    // Inside a list, "- talento: x" is an item; "- Escola: x" is a field.
    if (current && item && !(labelled && byLabel.has(fold(labelled[1])))) {
      raw.get(current.field)!.push(item[1]);
    } else if (labelled) {
      start(labelled[1], false, labelled[2].trim());
    } else {
      problem(`linha não reconhecida "${line.trim().slice(0, 60)}"`);
    }
  }
  close();

  if (result.entries.length === 0) {
    result.errors.push('Nenhum registro: cada um começa com "## Nome".');
  }
  return result;
}

// ── Template ─────────────────────────────────────────────

export const compendiumTemplate = (kind: TCompendiumKind) =>
  kind === 'spells'
    ? `# Magias

## Exemplo de Magia
- Estado: rascunho
- Círculo: 2
- PM: 3
- Resumo: Uma frase curta.
- Classes e arquétipos: mago; bruxo
- Escolas: Evocação
- Elementos: Fogo
- Funções: Dano, Controle
- Ativação: ação padrão
- Gatilho: quando um aliado cai
- Concentração: sim
- Limites: 1 por rodada
- Alcance: 9 metros
- Duração: 1 minuto
- Valores:
  - Dano = 2d6 + INT

### Descrição
O texto completo da magia.
`
    : `# Talentos

## Exemplo de Talento
- Estado: rascunho
- Categoria: Talento de Combate
- Resumo: Uma frase curta.
- Ativação: reação
- Custo: 2 PM
- Limites: 1 por combate
- Aumento de recurso: +1 PM
- Repetível: não
- Requisitos:
  - nível 3
  - FOR 13 ou DES 13
  - talento: Outro Talento

### Benefício
O texto completo do talento.
`;

// ── Reading ──────────────────────────────────────────────

/** Shown elsewhere on the screen, or staff only. */
const NOT_A_FACT = ['status', 'summary', 'access'];

const capitalized = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1);

/** The 2.0 fields a record has, as label and text, for the reading screens. */
export function compendiumFacts(
  kind: TCompendiumKind,
  record: object
): { label: string; value: string }[] {
  const data = record as TRecord;
  const facts = of(kind, NEW_FIELDS)
    .filter((f) => !NOT_A_FACT.includes(f.key))
    .flatMap((f) => {
      const value = f.format(data[f.key]);
      return value
        ? [{ label: f.label, value: capitalized(value.replace(/; /g, '\n')) }]
        : [];
    });
  if (kind === 'spells' && typeof data.mpCost === 'number') {
    facts.unshift({ label: 'Custo em PM', value: String(data.mpCost) });
  }
  return facts;
}

interface IClassName {
  _id: string;
  name: string;
  slug?: string;
  kit?: { archetypes?: { id: string; name: string }[] };
}

/** Names by class id, class slug and `slug/archetype`, for the spell chips. */
export const classNameMap = (options: IClassName[]): Record<string, string> =>
  Object.fromEntries(
    options.flatMap((o) => [
      [o._id, o.name],
      [o.slug ?? o._id, o.name],
      ...(o.kit?.archetypes ?? []).map((a) => [
        `${o.slug}/${a.id}`,
        `${o.name}: ${a.name}`,
      ]),
    ])
  );
