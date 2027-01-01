import type IDeity from '../db/deities/deity';
import type {
  IDeityRef,
  IDeityRelations,
  IDeitySection,
  IDivineTrait,
  TDeityCategory,
  TDeityGender,
} from '../db/deities/deity';
import { classSlug } from '../db/l10n/classes';
import { resolveDomain } from '../db/l10n/domains';
import { decodeHtmlEntities } from '../lib/htmlEntities';

/**
 * Reads the deities topic of the forum: the opening post lists the deities by
 * category, and each following post is one deity (heading, image, summary, lore
 * sections, divine trait and a block of "Label: value" lines).
 */

export interface IDeityPost {
  id: number;
  /** Inner HTML of the message. */
  content: string;
}

export interface IDeitySummaryEntry {
  postId: number;
  name: string;
  category: TDeityCategory;
}

export interface IDeityParse {
  deity: IDeity;
  /** Fields the post does not give, or gives in a way we cannot split. */
  missing: string[];
  /** Things kept as written that someone should look at. */
  warnings: string[];
}

const BOLD_ON = '\u0001';
const BOLD_OFF = '\u0002';

const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export const deitySlug = (name: string): string =>
  classSlug(name.replace(/['’]/g, ''));

/** Splits the HTML of a topic page into messages, ads left out. */
export function topicMessages(html: string): IDeityPost[] {
  return html.split(/(?=<div id="p\d+" class="poster-row)/).flatMap((piece) => {
    const id = Number(/^<div id="p(\d+)"/.exec(piece)?.[1] ?? 0);
    const from = piece.indexOf('<div class="content clearfix">');
    const to = piece.indexOf('<div class="poster-user"', from);
    if (!id || from === -1 || to === -1) return [];
    return [{ id, content: piece.slice(from, to) }];
  });
}

const CATEGORY_HEADINGS: [string, TDeityCategory][] = [
  ['deuses maiores', 'maior'],
  ['deuses antigos', 'antigo'],
  ['novos deuses', 'novo'],
];

/** The "Sumário" of the opening post: which posts are deities, and of what kind. */
export function parseDeitySummary(content: string): IDeitySummaryEntry[] {
  const entries: IDeitySummaryEntry[] = [];
  let category: TDeityCategory | undefined;
  const tokens =
    /class="spoiler_title"[^>]*>([^<]*)<|<a href="[^"]*#(\d+)"[^>]*>([^<]*)</g;
  for (const [, heading, postId, label] of content.matchAll(tokens)) {
    if (heading !== undefined) {
      const folded = fold(decodeHtmlEntities(heading));
      category = CATEGORY_HEADINGS.find(([h]) => folded.startsWith(h))?.[1];
    } else if (category) {
      const name = decodeHtmlEntities(label).split(' - ')[0].trim();
      entries.push({ postId: Number(postId), name, category });
    }
  }
  return entries;
}

/** HTML of a message as lines of game text, `**bold**` closed on each line. */
export function deityLines(html: string): string[] {
  const marked = html
    .replace(/[\r\n]+/g, ' ')
    .replace(/<(strong|b)\b[^>]*>/gi, BOLD_ON)
    .replace(/<\/(strong|b)>/gi, BOLD_OFF)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|dt|dd|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  let open = false;
  return decodeHtmlEntities(marked)
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((raw) => {
      let line = (open ? BOLD_ON : '') + raw;
      open = line.lastIndexOf(BOLD_ON) > line.lastIndexOf(BOLD_OFF);
      if (open) line += BOLD_OFF;
      return (
        line
          // Spaces go outside the marks, and empty or touching marks go away.
          .replace(/\u0001(\s+)/g, '$1\u0001')
          .replace(/(\s+)\u0002/g, '\u0002$1')
          .replace(/\u0001\u0002/g, '')
          .replace(/\u0002(\s*)\u0001/g, '$1')
          .replace(/[\u0001\u0002]/g, '**')
          .trim()
      );
    });
}

const plain = (line: string): string => line.replace(/\*\*/g, '').trim();

const joinText = (lines: string[]): string =>
  lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const SECTIONS: Record<string, { key: string; title: string; sub?: boolean }> =
  {
    historia: { key: 'historia', title: 'História' },
    relacoes: { key: 'relacoes', title: 'Relações' },
    aparencia: { key: 'aparencia', title: 'Aparência' },
    reino: { key: 'reino', title: 'Reino' },
    seguidores: { key: 'seguidores', title: 'Seguidores' },
    racas: { key: 'racas', title: 'Raças', sub: true },
    classes: { key: 'classes', title: 'Classes', sub: true },
    motivacoes: { key: 'motivacoes', title: 'Motivações' },
    ritos: { key: 'ritos', title: 'Ritos' },
    oferendas: { key: 'oferendas', title: 'Oferendas' },
  };

/** Raças and Classes are optional: most posts write them inside Seguidores. */
const REQUIRED_SECTIONS = [
  'historia',
  'relacoes',
  'aparencia',
  'reino',
  'seguidores',
  'ritos',
];

type TFieldKey =
  | 'titles'
  | 'plane'
  | 'powerLevel'
  | 'tendency'
  | 'allies'
  | 'rivals'
  | 'portfolio'
  | 'domains'
  | 'subdomains'
  | 'favoriteWeapons'
  | 'artifact'
  | 'sacredSymbol'
  | 'element'
  | 'sacredGem'
  | 'sacredColor'
  | 'sacredMonth'
  | 'orderName';

const FIELD_LABELS: Record<string, TFieldKey> = {
  titulos: 'titles',
  'plano de origem': 'plane',
  'plano natal': 'plane',
  'nivel de poder': 'powerLevel',
  'poder divino': 'powerLevel',
  tendencia: 'tendency',
  alinhamento: 'tendency',
  'divindades aliadas': 'allies',
  'deidades aliadas': 'allies',
  'divindades rivais': 'rivals',
  'deidades rivais': 'rivals',
  'divindades inimigas': 'rivals',
  'deidades inimigas': 'rivals',
  portfolio: 'portfolio',
  dominios: 'domains',
  subdominios: 'subdomains',
  'arma predileta': 'favoriteWeapons',
  'arma favorita': 'favoriteWeapons',
  'armas favoritas': 'favoriteWeapons',
  'armas prediletas': 'favoriteWeapons',
  artefato: 'artifact',
  reliquia: 'artifact',
  'simbolo sagrado': 'sacredSymbol',
  'elemento associado': 'element',
  'gema sagrada': 'sacredGem',
  'cor sagrada': 'sacredColor',
  'mes sagrado': 'sacredMonth',
  'ordem divina': 'orderName',
};

const REQUIRED_FIELDS: TFieldKey[] = [
  'titles',
  'plane',
  'powerLevel',
  'tendency',
  'allies',
  'rivals',
  'portfolio',
  'domains',
  'favoriteWeapons',
  'artifact',
  'sacredGem',
  'sacredColor',
  'sacredMonth',
  'orderName',
];

/** Splits on commas that are not inside parentheses. */
function splitList(value: string): string[] {
  return value
    .split(/,(?![^()]*\))/)
    .map((item) => item.trim())
    .filter((item) => item && item !== '—' && item !== '-');
}

/** Splits on " ou " that is not inside parentheses. */
const splitOr = (value: string): string[] =>
  value
    .split(/\s+ou\s+(?![^()]*\))/)
    .map((item) => item.trim())
    .filter(Boolean);

const EPITHET = /^(.+?)(?:,\s*|\s+)((?:o|a)\s+.+)$/;

export function splitEpithet(full: string): {
  name: string;
  epithet?: string;
} {
  const match = EPITHET.exec(full.trim());
  return match
    ? { name: match[1].trim(), epithet: match[2].trim() }
    : { name: full.trim() };
}

function parseRelations(text: string, warnings: string[]): IDeityRelations {
  if (/^(nenhum|—|-)/i.test(text)) return { text, refs: [] };
  const items: string[] = [];
  for (const piece of splitList(text)) {
    // "Rhalgr, o Destruidor" is one deity.
    if (items.length && /^(o|a)\s/.test(piece)) {
      items[items.length - 1] += `, ${piece}`;
    } else items.push(piece);
  }
  const refs: IDeityRef[] = [];
  for (const item of items) {
    const note = /\(([^)]*)\)/.exec(item)?.[1];
    const { name } = splitEpithet(item.replace(/\s*\([^)]*\)/g, ''));
    if (!/^\p{Lu}/u.test(name) || name.split(/\s+/).length > 2) {
      warnings.push(
        `relação que não é um nome, mantida só no texto: "${item}"`
      );
      continue;
    }
    refs.push({ name, slug: deitySlug(name), ...(note ? { note } : {}) });
  }
  return { text, refs };
}

const TRAIT_HEADING = /^tracos?(?: divino)?\s*(?:[:\-–—]\s*(.*))?$/;
const EFFECT_LABEL = /^(?:efeito|benef[ií]cios?)\s*:\s*/i;

function parseTrait(
  heading: string,
  lines: string[],
  missing: string[]
): IDivineTrait | undefined {
  const body = [...lines];
  const skipBlank = () => {
    while (body.length && !body[0]) body.shift();
  };
  skipBlank();
  let name = heading.replace(/^[^:\-–—]*(?:[:\-–—]\s*|$)/, '').trim();
  if (!name) name = plain(body.shift() ?? '');
  skipBlank();
  if (!name) {
    missing.push('divineTrait');
    return undefined;
  }

  const at = body.findIndex((line) => EFFECT_LABEL.test(plain(line)));
  let text = joinText(body);
  let effect = '';
  if (at === -1) {
    missing.push('divineTrait.effect (sem rótulo; tudo ficou no texto)');
  } else {
    text = joinText(body.slice(0, at));
    const inline = body[at]
      .replace(/^\*\*[^*]*:\s*\*\*\s*/, '')
      .replace(EFFECT_LABEL, '');
    effect = joinText([inline, ...body.slice(at + 1)]);
    if (!text) missing.push('divineTrait.text');
    if (!effect) missing.push('divineTrait.effect');
  }
  return { name, text, effect, legacy: true, needsReview: true };
}

/** Name in the heading of a message, epithet dropped. */
export function postDeityName(content: string): string {
  const heading = /<h3\b[^>]*>([\s\S]*?)<\/h3>/i.exec(content);
  return splitEpithet(plain(deityLines(heading?.[1] ?? '').join(' '))).name;
}

/**
 * The post of a summary entry. The heading wins over the link: a summary link
 * may point to another deity's post.
 */
export function findDeityPost(
  entry: IDeitySummaryEntry,
  posts: IDeityPost[]
): IDeityPost | undefined {
  const wanted = deitySlug(splitEpithet(entry.name).name);
  const named = (post: IDeityPost) =>
    deitySlug(postDeityName(post.content)) === wanted;
  const linked = posts.find((post) => post.id === entry.postId);
  return linked && named(linked) ? linked : posts.find(named);
}

/**
 * "Deusa ..." or "Deus ..." opening the summary. Further in, only "deusa" says
 * anything: "Neutro e Bom deus da vida" is written of Hydaelyn, whom the lore
 * calls a goddess.
 */
export function summaryGender(summary: string): TDeityGender | undefined {
  const text = plain(summary);
  if (/\bdeusa\b/i.test(text)) return 'f';
  return /^deus\b/i.test(text) ? 'm' : undefined;
}

export function parseDeityPost(
  post: IDeityPost,
  category: TDeityCategory
): IDeityParse {
  const missing: string[] = [];
  const warnings: string[] = [];

  const heading = /<h3\b[^>]*>([\s\S]*?)<\/h3>/i.exec(post.content);
  const title = plain(deityLines(heading?.[1] ?? '').join(' '));
  const { name, epithet } = splitEpithet(title);
  const image = /<img\b[^>]*?\ssrc="(https?:\/\/[^"]+)"/i.exec(
    post.content
  )?.[1];
  const lines = deityLines(
    heading ? post.content.replace(heading[0], '') : post.content
  );

  const intro: string[] = [];
  const sections: (IDeitySection & { lines: string[] })[] = [];
  const traitLines: string[] = [];
  let traitHeading: string | undefined;
  const fields: Partial<Record<TFieldKey, string>> = {};
  let mode: 'intro' | 'section' | 'trait' | 'fields' = 'intro';

  for (const line of lines) {
    const bare = plain(line);
    const folded = fold(bare);
    const labelled = /^([^:]{3,30}):\s*(.*)$/.exec(bare);
    const field = labelled ? FIELD_LABELS[fold(labelled[1].trim())] : undefined;

    if (field && (mode === 'fields' || field === 'titles')) {
      mode = 'fields';
      fields[field] = labelled![2].trim();
      continue;
    }
    if (folded === 'informacoes gerais') {
      mode = 'fields';
      continue;
    }
    if (mode === 'fields') {
      if (bare) warnings.push(`linha não reconhecida nos campos: "${bare}"`);
      continue;
    }

    // "Raças: text" on one line also opens the section.
    const inline = /^\*\*(Raças|Classes):?\*\*:?\s*(.*)$/i.exec(line);
    const section =
      SECTIONS[inline ? fold(inline[1]) : folded.replace(/:$/, '')];
    // Inside the trait only Ritos and Oferendas end it.
    if (
      section &&
      (mode !== 'trait' || ['ritos', 'oferendas'].includes(section.key))
    ) {
      sections.push({
        ...section,
        text: '',
        lines: inline?.[2] ? [inline[2]] : [],
      });
      mode = 'section';
      continue;
    }
    if (mode !== 'trait' && TRAIT_HEADING.test(folded)) {
      traitHeading = bare;
      mode = 'trait';
      continue;
    }
    if (mode === 'trait') traitLines.push(line);
    else if (mode === 'section') sections[sections.length - 1].lines.push(line);
    else intro.push(line);
  }

  const summary = joinText(intro);
  if (!name) missing.push('name');
  if (!image) missing.push('image');
  if (!summary) missing.push('summary');
  for (const key of REQUIRED_SECTIONS) {
    if (!sections.some((s) => s.key === key)) missing.push(`seção ${key}`);
  }
  for (const key of REQUIRED_FIELDS) {
    if (!fields[key]) missing.push(key);
  }

  let divineTrait: IDivineTrait | undefined;
  if (traitHeading === undefined) missing.push('divineTrait');
  else divineTrait = parseTrait(traitHeading, traitLines, missing);

  const domains = splitList(fields.domains ?? '').map((label) => {
    const found = resolveDomain(label);
    if (!found) warnings.push(`domínio não resolvido: "${label}"`);
    return { label, ...(found ? { slug: found.slug } : {}) };
  });

  const optional = <K extends TFieldKey>(key: K) =>
    fields[key] ? { [key]: fields[key] } : {};

  const gender = summaryGender(summary);
  if (!gender) warnings.push(`gênero não definido pelo resumo: "${summary}"`);

  const deity: IDeity = {
    slug: deitySlug(name),
    name,
    ...(epithet ? { epithet } : {}),
    ...(image ? { image } : {}),
    summary,
    category,
    ...(gender ? { gender } : {}),
    sections: sections.map(({ lines: body, ...section }) => ({
      ...section,
      text: joinText(body),
    })),
    ...optional('powerLevel'),
    ...optional('tendency'),
    ...optional('plane'),
    titles: splitList(fields.titles ?? ''),
    portfolio: splitList(fields.portfolio ?? ''),
    allies: parseRelations(fields.allies ?? '', warnings),
    rivals: parseRelations(fields.rivals ?? '', warnings),
    ...optional('artifact'),
    ...optional('sacredGem'),
    ...optional('sacredColor'),
    ...optional('sacredMonth'),
    ...optional('sacredSymbol'),
    ...optional('element'),
    ...(divineTrait ? { divineTrait } : {}),
    domains,
    subdomains: splitList(fields.subdomains ?? ''),
    favoriteWeapons: splitList(fields.favoriteWeapons ?? '').flatMap((w) =>
      splitOr(w)
    ),
    ...optional('orderName'),
    sourcePostId: post.id,
  };

  return { deity, missing, warnings };
}
