import type {
  IEvolution,
  IRaceProfile,
  IRaceTrait,
  ISubrace,
} from '../../db/races/race.d';
import { isConvertibleUrl, isStoredArt } from './art';
import { reasonOf, type IAffectedSheet, type TRaceShape } from './diff';
import { textDiff, type ITextDiffPart } from './textDiff';

export type TReviewState = 'new' | 'changed' | 'removed' | 'same';

export interface IReviewTable {
  head: string[];
  rows: string[][];
}

export type TReviewValue = string | string[] | IReviewTable;

export interface IReviewItem {
  id: string;
  label: string;
  state: TReviewState;
  /** Value in the database; absent for `new`. */
  current?: TReviewValue;
  /** Value in the document; absent for `removed`. */
  next?: TReviewValue;
  detail?: { textDiff?: ITextDiffPart[] };
  /** Sheets that point to this item, which the replacement would remove. */
  blocking?: { affected: IAffectedSheet[] };
  hint?: string;
}

export interface IReviewGroup {
  id: string;
  label: string;
  items: IReviewItem[];
}

export interface IRaceReview {
  groups: IReviewGroup[];
  totals: Record<TReviewState, number>;
}

type TProfileLike = Partial<IRaceProfile> &
  Partial<Pick<ISubrace, 'name' | 'group'>> &
  Partial<Pick<IEvolution, 'origin'>>;

const CARD_FIELDS: [keyof TProfileLike, string][] = [
  ['epithet', 'Subtítulo'],
  ['aka', 'Também chamada'],
  ['access', 'Acesso'],
  ['exclusiveOf', 'Acesso exclusivo de'],
  ['rarity', 'Raridade'],
  ['height', 'Altura'],
  ['maturity', 'Maturidade'],
  ['longevity', 'Longevidade'],
  ['age', 'Idade'],
  ['alignment', 'Tendência'],
  ['size', 'Tamanho'],
  ['speed', 'Deslocamento'],
  ['languages', 'Idiomas'],
  ['languagesOverride', 'Idiomas (correção da staff)'],
];

const APTITUDE_FIELDS: [keyof TProfileLike, string][] = [
  ['abilityScoreIncrease', 'Aumento de atributo'],
  ['abilityBonusOverride', 'Aumento de atributo (correção da staff)'],
  ['creationGrants', 'Concedido na criação'],
  ['availability', 'Disponibilidade por sexo'],
  ['familyLineExamples', 'Exemplos de linhagem familiar'],
];

const TEXT_FIELDS: [keyof TProfileLike, string][] = [
  ['history', 'Origens e história'],
  ['behavior', 'Comportamento geral'],
  ['physical', 'Características físicas'],
];

const LONG_TEXT = 80;
// Above this many traits the rename hint (quadratic) is skipped.
const HINT_LIMIT = 200;

const text = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  return value.trim() === '' ? undefined : value;
};

function fieldValue(
  profile: TProfileLike | undefined,
  key: keyof TProfileLike
): TReviewValue | undefined {
  if (!profile) return undefined;
  const value = profile[key];
  if (key === 'availability') {
    const a = profile.availability;
    if (!a) return undefined;
    const sex = a.sex === 'M' ? 'Masculino' : a.sex === 'F' ? 'Feminino' : '';
    const joined = [sex, a.note].filter(Boolean).join(' — ');
    return joined || undefined;
  }
  if (Array.isArray(value)) {
    const list = value.filter((v) => typeof v === 'string' && v.trim());
    return list.length ? (list as string[]) : undefined;
  }
  return text(value);
}

const same = (a: TReviewValue | undefined, b: TReviewValue | undefined) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function makeItem(
  id: string,
  label: string,
  current: TReviewValue | undefined,
  next: TReviewValue | undefined
): IReviewItem | null {
  if (current === undefined && next === undefined) return null;
  if (current === undefined) return { id, label, state: 'new', next };
  if (next === undefined) return { id, label, state: 'removed', current };
  if (same(current, next)) return { id, label, state: 'same', current, next };
  const item: IReviewItem = { id, label, state: 'changed', current, next };
  if (
    typeof current === 'string' &&
    typeof next === 'string' &&
    (current.length > LONG_TEXT || next.length > LONG_TEXT)
  ) {
    item.detail = { textDiff: textDiff(current, next) };
  }
  return item;
}

const push = (list: IReviewItem[], item: IReviewItem | null) => {
  if (item) list.push(item);
};

// ── Traits ───────────────────────────────────────────────

const STATUS = 'Regra ainda não fechada';

export function traitTable(trait: IRaceTrait): IReviewTable {
  const rows: string[][] = [];
  const add = (label: string, value: string | undefined) => {
    if (text(value)) rows.push([label, value as string]);
  };
  const m = trait.meta ?? {};
  add('Tipo', m.type);
  add('Uso', m.usage);
  add('Ação', m.action);
  add('Alcance', m.range);
  add('Duração', m.duration);
  add('Escolha', m.choice);
  add('Condição', m.condition);
  add('Substitui', m.replaces);
  if (m.status === 'pending') add('Estado', STATUS);
  add('Nota', m.note);
  for (const pair of m.extra ?? []) add(pair.label, pair.value);
  add('Descrição', trait.description);
  if (trait.table?.head?.length) {
    rows.push([
      'Tabela',
      [trait.table.head, ...(trait.table.rows ?? [])]
        .map((row) => row.join(' | '))
        .join('\n'),
    ]);
  }
  if (trait.options?.length) {
    rows.push(['Opções', trait.options.map((o) => o.name).join(', ')]);
  }
  return { head: ['Campo', 'Valor'], rows };
}

const wordSet = (value: string) =>
  new Set(value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

function similarity(a: string, b: string) {
  const x = wordSet(a);
  const y = wordSet(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / (x.size + y.size - shared);
}

/** For each removed/added trait, the best counterpart that looks like a rename. */
function renameHints(
  before: IRaceTrait[],
  after: IRaceTrait[]
): { removed: Map<string, string>; added: Map<string, string> } {
  const removed = new Map<string, string>();
  const added = new Map<string, string>();
  const old = before.filter((t) => !after.some((n) => n.name === t.name));
  const fresh = after.filter((t) => !before.some((o) => o.name === t.name));
  if (old.length > HINT_LIMIT || fresh.length > HINT_LIMIT) {
    return { removed, added };
  }
  for (const gone of old) {
    let best: IRaceTrait | null = null;
    let score = 0;
    for (const candidate of fresh) {
      const s = similarity(gone.description, candidate.description);
      if (s > score) {
        score = s;
        best = candidate;
      }
    }
    if (best && score >= 0.6) {
      removed.set(gone.name, best.name);
      added.set(best.name, gone.name);
    }
  }
  return { removed, added };
}

const blockingOf = (
  affected: IAffectedSheet[],
  reasons: string[]
): IReviewItem['blocking'] => {
  const wanted = new Set(reasons);
  const hits = affected.flatMap((sheet) => {
    const hit = sheet.reasons.filter((r) => wanted.has(r));
    return hit.length ? [{ ...sheet, reasons: hit }] : [];
  });
  return hits.length ? { affected: hits } : undefined;
};

function traitItems(
  prefix: string,
  labelPrefix: string,
  before: IRaceTrait[],
  after: IRaceTrait[],
  affected: IAffectedSheet[],
  reasonFor: (name: string) => string | null,
  /** Names that still exist elsewhere (a trait that only moved of list). */
  elsewhere: ReadonlySet<string> = new Set()
): IReviewItem[] {
  const old = new Map(before.map((t) => [t.name, t]));
  const next = new Map(after.map((t) => [t.name, t]));
  const hints = renameHints(before, after);
  const items: IReviewItem[] = [];
  for (const t of after) {
    const prior = old.get(t.name);
    const item = makeItem(
      `${prefix}:${t.name}`,
      `${labelPrefix}${t.name}`,
      prior ? traitTable(prior) : undefined,
      traitTable(t)
    ) as IReviewItem;
    if (item.state === 'changed' && prior) {
      if (prior.description !== t.description) {
        item.detail = { textDiff: textDiff(prior.description, t.description) };
      }
    }
    const was = hints.added.get(t.name);
    if (item.state === 'new' && was) {
      item.hint = `Parece a habilidade "${was}" renomeada.`;
    }
    items.push(item);
  }
  for (const t of before) {
    if (next.has(t.name)) continue;
    const item: IReviewItem = {
      id: `${prefix}:${t.name}`,
      label: `${labelPrefix}${t.name}`,
      state: 'removed',
      current: traitTable(t),
    };
    const to = hints.removed.get(t.name);
    if (to) item.hint = `Parece renomeada para "${to}".`;
    const reason = elsewhere.has(t.name) ? null : reasonFor(t.name);
    const blocking = reason ? blockingOf(affected, [reason]) : undefined;
    if (blocking) item.blocking = blocking;
    items.push(item);
  }
  return items;
}

// ── Profile (race, sub-race, evolution) ──────────────────

interface IProfileParts {
  card: IReviewItem[];
  aptitudes: IReviewItem[];
  facts: IReviewItem[];
  texts: IReviewItem[];
}

function profileParts(
  prefix: string,
  before: TProfileLike | undefined,
  after: TProfileLike | undefined
): IProfileParts {
  const parts: IProfileParts = {
    card: [],
    aptitudes: [],
    facts: [],
    texts: [],
  };
  for (const [key, label] of CARD_FIELDS) {
    push(
      parts.card,
      makeItem(
        `${prefix}field:${key}`,
        label,
        fieldValue(before, key),
        fieldValue(after, key)
      )
    );
  }
  for (const [key, label] of APTITUDE_FIELDS) {
    push(
      parts.aptitudes,
      makeItem(
        `${prefix}field:${key}`,
        label,
        fieldValue(before, key),
        fieldValue(after, key)
      )
    );
  }
  const oldFacts = new Map((before?.facts ?? []).map((f) => [f.label, f]));
  const newFacts = new Map((after?.facts ?? []).map((f) => [f.label, f]));
  for (const label of new Set([...newFacts.keys(), ...oldFacts.keys()])) {
    push(
      parts.facts,
      makeItem(
        `${prefix}fact:${label}`,
        label,
        text(oldFacts.get(label)?.value),
        text(newFacts.get(label)?.value)
      )
    );
  }
  for (const [key, label] of TEXT_FIELDS) {
    push(
      parts.texts,
      makeItem(
        `${prefix}field:${key}`,
        label,
        fieldValue(before, key),
        fieldValue(after, key)
      )
    );
  }
  const notes = (p?: TProfileLike) => {
    const joined = (p?.notes ?? []).filter(text).join('\n\n');
    return text(joined);
  };
  push(
    parts.texts,
    makeItem(`${prefix}field:notes`, 'Notas', notes(before), notes(after))
  );
  return parts;
}

const group = (
  id: string,
  label: string,
  items: IReviewItem[]
): IReviewGroup | null => (items.length ? { id, label, items } : null);

const listOf = (list: { slug?: string }[] | undefined) => list ?? [];

function slugsOf<T extends { slug?: string }>(
  before: T[] | undefined,
  after: T[] | undefined
) {
  const next = listOf(after).map((i) => i.slug ?? '');
  const gone = listOf(before)
    .map((i) => i.slug ?? '')
    .filter((s) => !next.includes(s));
  return { next, gone };
}

function subGroup(
  kind: 'sub' | 'evo',
  slug: string,
  before: (ISubrace | IEvolution) | undefined,
  after: (ISubrace | IEvolution) | undefined,
  affected: IAffectedSheet[]
): IReviewGroup | null {
  const noun = kind === 'sub' ? 'Sub-raça' : 'Evolução';
  const name = after?.name ?? before?.name ?? slug;
  const id = `${kind}:${slug}`;
  const label = `${noun}: ${name}`;
  if (!after && before) {
    const reason =
      kind === 'sub' ? reasonOf.subrace(slug) : reasonOf.evolution(slug);
    const item: IReviewItem = {
      id,
      label: `${noun} removida`,
      state: 'removed',
      current: [
        before.name,
        ...(before.traits ?? []).map((t) => `Habilidade: ${t.name}`),
      ],
    };
    const blocking = blockingOf(affected, [reason]);
    if (blocking) item.blocking = blocking;
    return { id, label, items: [item] };
  }
  const prefix = `${id}:`;
  const parts = profileParts(prefix, before, after);
  const items: IReviewItem[] = [];
  push(items, makeItem(`${prefix}name`, 'Nome', before?.name, after?.name));
  push(
    items,
    makeItem(`${prefix}group`, 'Grupo', text(before?.group), text(after?.group))
  );
  if (kind === 'evo') {
    push(
      items,
      makeItem(
        `${prefix}origin`,
        'Origem',
        text((before as IEvolution | undefined)?.origin),
        text((after as IEvolution | undefined)?.origin)
      )
    );
  }
  items.push(...parts.card, ...parts.aptitudes, ...parts.facts, ...parts.texts);
  items.push(
    ...traitItems(
      `${prefix}trait`,
      'Habilidade: ',
      before?.traits ?? [],
      after?.traits ?? [],
      affected,
      kind === 'sub' ? (n) => reasonOf.trait(n, slug) : () => null
    )
  );
  if (!before) {
    for (const item of items) {
      if (item.state === 'new' && item.id === `${prefix}name`) {
        item.hint = `${noun} nova.`;
      }
    }
  }
  return group(id, label, items);
}

// ── Images ───────────────────────────────────────────────

const imageValue = (image: { url?: string; focus?: string } | undefined) =>
  image?.url ? [image.url, `Foco: ${image.focus || 'centro'}`] : undefined;

function imageItem(
  id: string,
  label: string,
  before: { url?: string; focus?: string } | undefined,
  after: { url?: string; focus?: string } | undefined
): IReviewItem | null {
  const item = makeItem(id, label, imageValue(before), imageValue(after));
  if (!item) return null;
  const notes: string[] = [];
  if (after?.url && !isStoredArt(after.url)) {
    notes.push(
      isConvertibleUrl(after.url)
        ? 'A imagem do documento é convertida para o site depois de salvar.'
        : 'Link externo: fica como está, sem conversão.'
    );
  }
  if (isStoredArt(before?.url) && item.state !== 'same') {
    notes.push('A imagem atual será apagada.');
  }
  if (notes.length) item.hint = notes.join(' ');
  return item;
}

function imageGroup(before: TRaceShape, after: TRaceShape) {
  const items: IReviewItem[] = [];
  const oldImages = before.images ?? [];
  const newImages = after.images ?? [];
  for (let i = 0; i < Math.max(oldImages.length, newImages.length); i++) {
    push(
      items,
      imageItem(
        `image:race:${i}`,
        i === 0 ? 'Capa da raça' : `Galeria ${i}`,
        oldImages[i],
        newImages[i]
      )
    );
  }
  for (const [kind, noun, a, b] of [
    ['sub', 'Sub-raça', before.subraces, after.subraces],
    ['evo', 'Evolução', before.evolutions, after.evolutions],
  ] as const) {
    const { next, gone } = slugsOf(a, b);
    for (const slug of [...next, ...gone]) {
      const prior = listOf(a).find((i) => i.slug === slug) as
        ISubrace | undefined;
      const now = listOf(b).find((i) => i.slug === slug) as
        ISubrace | undefined;
      push(
        items,
        imageItem(
          `image:${kind}:${slug}`,
          `${noun}: ${now?.name ?? prior?.name ?? slug}`,
          prior?.image,
          now?.image
        )
      );
    }
  }
  return group('images', 'Imagens', items);
}

// ── Whole race ───────────────────────────────────────────

/**
 * What replaces what, item by item. `next` is what will be written (summary
 * fallback already applied) and `affected` the sheets `findAffected` reports.
 */
export function buildReview(
  before: TRaceShape,
  next: TRaceShape,
  affected: IAffectedSheet[]
): IRaceReview {
  const race = profileParts('', before, next);
  const groups: IReviewGroup[] = [];
  const add = (g: IReviewGroup | null) => {
    if (g) groups.push(g);
  };

  const identity: IReviewItem[] = [];
  push(
    identity,
    makeItem('field:name', 'Nome', text(before.name), text(next.name))
  );
  push(
    identity,
    makeItem(
      'field:unique',
      'Raça única',
      before.unique === undefined ? undefined : before.unique ? 'Sim' : 'Não',
      next.unique === undefined ? undefined : next.unique ? 'Sim' : 'Não'
    )
  );
  push(
    identity,
    makeItem(
      'field:sourceUrl',
      'Tópico do fórum',
      text(before.sourceUrl),
      text(next.sourceUrl)
    )
  );
  const rules = (r: TRaceShape) => {
    const list = (r.choiceRules ?? []).map(
      (c) => `${c.name}: ${c.description}${c.points ? ` (${c.points})` : ''}`
    );
    return list.length ? list : undefined;
  };
  push(
    identity,
    makeItem(
      'field:choiceRules',
      'Regras de escolha',
      rules(before),
      rules(next)
    )
  );
  identity.push(...race.card, ...race.aptitudes);
  add(group('identity', 'Identidade e perfil', identity));

  add(group('facts', 'Informações', race.facts));

  const summary = makeItem(
    'field:summary',
    'Frase de apresentação',
    text(before.summary),
    text(next.summary)
  );
  add(group('texts', 'Textos', [...(summary ? [summary] : []), ...race.texts]));

  const names = (r: TRaceShape) =>
    new Set(
      [...(r.traits ?? []), ...(r.baseOnlyTraits ?? [])].map((t) => t.name)
    );
  const stillThere = names(next);
  const traits = traitItems(
    'trait',
    '',
    before.traits ?? [],
    next.traits ?? [],
    affected,
    (n) => reasonOf.trait(n),
    stillThere
  );
  const baseOnly = traitItems(
    'base',
    'Só da raça base: ',
    before.baseOnlyTraits ?? [],
    next.baseOnlyTraits ?? [],
    affected,
    (n) => reasonOf.trait(n),
    stillThere
  );
  add(group('traits', 'Habilidades compartilhadas', [...traits, ...baseOnly]));

  for (const [kind, a, b] of [
    ['sub', before.subraces, next.subraces],
    ['evo', before.evolutions, next.evolutions],
  ] as const) {
    const { next: kept, gone } = slugsOf(a, b);
    for (const slug of [...kept, ...gone]) {
      add(
        subGroup(
          kind,
          slug,
          listOf(a).find((i) => i.slug === slug) as ISubrace | undefined,
          listOf(b).find((i) => i.slug === slug) as ISubrace | undefined,
          affected
        )
      );
    }
  }

  const lineageItems: IReviewItem[] = [];
  const lineageValue = (l?: {
    name?: string;
    element?: string;
    color?: string;
  }) =>
    l
      ? [l.name ?? '', `Elemento: ${l.element ?? ''}`, `Cor: ${l.color ?? ''}`]
      : undefined;
  const { next: keptLin, gone: goneLin } = slugsOf(
    before.lineages,
    next.lineages
  );
  for (const slug of [...keptLin, ...goneLin]) {
    const prior = listOf(before.lineages).find((l) => l.slug === slug) as
      { name?: string; element?: string; color?: string } | undefined;
    const now = listOf(next.lineages).find((l) => l.slug === slug) as
      { name?: string; element?: string; color?: string } | undefined;
    const item = makeItem(
      `lineage:${slug}`,
      `Linhagem: ${now?.name ?? prior?.name ?? slug}`,
      lineageValue(prior),
      lineageValue(now)
    );
    if (item?.state === 'removed') {
      const blocking = blockingOf(affected, [reasonOf.lineage(slug)]);
      if (blocking) item.blocking = blocking;
    }
    push(lineageItems, item);
  }
  add(group('lineages', 'Linhagens', lineageItems));

  add(imageGroup(before, next));

  const totals: Record<TReviewState, number> = {
    new: 0,
    changed: 0,
    removed: 0,
    same: 0,
  };
  for (const g of groups) for (const i of g.items) totals[i.state] += 1;
  return { groups, totals };
}
