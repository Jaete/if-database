import type {
  IPortalBlock,
  IPortalContent,
  PortalBlockType,
} from '@/db/portal/portal';
import { diffPaths, normalizePath, sameJson } from './paths';
import {
  PORTAL_SECTIONS,
  blockNames,
  listBlocks,
  parseBlockPath,
  blockScreen,
  screenName,
  sectionOfPath,
  type PortalScreenId,
} from './sections';

// Names shown in error links and in the conflict diff.

const HEADING_FIELDS = {
  'heading.icon': 'Ícone',
  'heading.title': 'Título',
  'heading.action': 'Botão “ver todas”',
  'heading.indexTitle': 'Título da janela “ver todas”',
} as const;

// Fields of a block, by `${type}.<path without indexes>`.
const BLOCK_FIELD_LABELS: Record<string, string> = {
  ...Object.fromEntries(
    (
      [
        'steps',
        'regions',
        'quests',
        'news',
        'characters',
        'events',
        'topics',
        'map',
      ] as const
    ).flatMap((type) => [
      [`${type}.id`, 'Identificador do bloco'],
      [`${type}.type`, 'Tipo do bloco'],
      [`${type}.source.mode`, 'Origem dos itens'],
      [`${type}.items`, 'Itens'],
    ])
  ),
  ...Object.fromEntries(
    (['quests', 'news', 'characters', 'events', 'topics'] as const).flatMap(
      (type) =>
        Object.entries(HEADING_FIELDS).map(([key, label]) => [
          `${type}.${key}`,
          label,
        ])
    )
  ),
  ...Object.fromEntries(
    (['quests', 'news'] as const).flatMap((type) => [
      [`${type}.source.feed`, 'Fonte do fórum'],
      [`${type}.source.limit`, 'Quantidade'],
      [`${type}.source.exclude`, 'Tópicos ocultos'],
      [`${type}.source.images`, 'Artes dos itens'],
    ])
  ),
  'quests.source.symbol': 'Símbolo',
  'quests.shortcuts': 'Atalhos do fórum',
  'steps.title': 'Título acima do guia',
  'steps.label': 'Rótulo dos passos',
  'regions.title': 'Título acima das regiões',
  'regions.label': 'Rótulo das regiões',
  'characters.label': 'Rótulo dos personagens',
  'steps.items.action.label': 'Texto do botão',
  'steps.items.action.href': 'Link do botão',
  'steps.items.copy': 'Texto do diálogo',
  'steps.items.image': 'Imagem do card',
  'regions.items.copy': 'Texto do diálogo',
  'regions.items.title': 'Nome',
  'quests.items.copy': 'Texto do diálogo',
  'quests.items.preview': 'Resumo na lista',
  'quests.items.status': 'Situação',
  'events.items.subtitle': 'Tipo',
  'events.items.copy': 'Texto do diálogo',
  'events.items.day': 'Dia',
  'events.items.month': 'Mês',
  'characters.items.copy': 'Texto do diálogo',
  'characters.items.title': 'Nome',
  'topics.items.title': 'Título do tópico',
  'topics.items.icon': 'Ícone',
  'topics.items.label': 'Rótulo na lista',
  'topics.items.category': 'Categoria no diálogo',
  'topics.items.copy': 'Resumo',
  'spotlight.id': 'Identificador do bloco',
  'spotlight.type': 'Tipo do bloco',
  'spotlight.plot': 'Trama',
  'spotlight.plot.show': 'Mostrar a trama',
  'spotlight.plot.label': 'Rótulo da trama',
  'spotlight.plot.title': 'Título da trama',
  'spotlight.plot.text': 'Texto da trama',
  'spotlight.plot.tagline': 'Chamada final',
  'spotlight.plot.image': 'Arte da trama',
  'spotlight.recent': 'Últimas mensagens',
  'spotlight.recent.show': 'Mostrar as últimas mensagens',
  'spotlight.recent.label': 'Rótulo das mensagens',
  'spotlight.recent.feed': 'Fonte do fórum',
  'spotlight.recent.limit': 'Quantidade',
  'spotlight.recent.pairLimit': 'Quantidade em linha dupla',
  'spotlight.recent.exclude': 'Tópicos ocultos',
  'spotlight.recent.shortcuts': 'Atalhos do fórum',
  'spotlight.ads': 'Anúncios',
  'spotlight.ads.show': 'Mostrar os anúncios',
  'spotlight.ads.label': 'Rótulo dos anúncios',
  'spotlight.items': 'Slides dos anúncios',
  'spotlight.items.image': 'Pôster',
  'spotlight.items.alt': 'Descrição da imagem',
  'spotlight.items.href': 'Link do pôster',
  'online.id': 'Identificador do bloco',
  'online.type': 'Tipo do bloco',
  'online.heading': 'Cabeçalho',
  'online.heading.icon': 'Ícone',
  'online.heading.title': 'Título',
  'online.heading.action': 'Botão “ver todas”',
  'online.heading.indexTitle': 'Título da janela “ver todas”',
  'online.show': 'Partes do bloco',
  'online.show.now': 'Mostrar online agora',
  'online.show.last24h': 'Mostrar últimas 24 horas',
  'online.show.record': 'Mostrar recorde',
  'online.show.totals': 'Mostrar totais',
  'online.limit': 'Nomes em “Online agora”',
  'map.image': 'Imagem do mapa',
  'map.eyebrow': 'Sobretítulo',
  'map.title': 'Título',
  'map.items': 'Itens da lista',
  'map.action.label': 'Texto do botão',
  'map.action.href': 'Link do botão',
};

// Exact fields (indexes stripped) outside the blocks.
const FIELD_LABELS: Record<string, string> = {
  logo: 'Logo',
  eyebrow: 'Nome ao lado do logo',
  'hero.image': 'Imagem do hero',
  'hero.label': 'Selo acima da frase',
  'hero.lines': 'Frases do hero',
  'nav.label': 'Rótulo',
  'nav.icon': 'Ícone',
  'nav.href': 'Link',
  'nav.section': 'Ao clicar',
  'nav.viewer': 'Ao clicar',
  'nav.newTab': 'Abrir em nova aba',
  'sections.*': 'Identificador',
  'sections.*.title': 'Título',
  'sections.*.copy': 'Texto',
  'sections.*.action.label': 'Texto do botão',
  'sections.*.action.href': 'Link do botão',
  'socials.name': 'Nome',
  'socials.icon': 'Ícone',
  'socials.href': 'Link',
  'footer.image': 'Imagem do rodapé',
  'footer.quote': 'Citação',
  'footer.communityTitle': 'Título das redes',
  rows: 'Linhas da home',
};

// Fallback by the last segment, for the items of the sections still to come.
const LEAF_LABELS: Record<string, string> = {
  title: 'Título',
  subtitle: 'Subtítulo',
  copy: 'Texto',
  image: 'Imagem',
  symbol: 'Símbolo',
  icon: 'Ícone',
  tone: 'Tom',
  label: 'Rótulo',
  href: 'Link',
  name: 'Nome',
  status: 'Situação',
  preview: 'Resumo',
  date: 'Data',
  day: 'Dia',
  month: 'Mês',
  role: 'Papel',
  focusY: 'Enquadramento',
  category: 'Categoria',
  author: 'Autor',
  replies: 'Respostas',
  views: 'Visualizações',
  lastPoster: 'Última resposta de',
  lastWhen: 'Quando',
  action: 'Botão',
  indexTitle: 'Título da janela',
  communityTitle: 'Título das redes',
  quote: 'Citação',
};

interface IDescribed {
  section: string;
  item: number | null;
  field: string;
}

/** Label of a path inside a block: `items.0.title` of a `news` block. */
function describeInBlock(type: PortalBlockType | null, rest: string) {
  const segments = rest === '' ? [] : rest.split('.');
  const bare = segments.filter((segment) => !/^\d+$/.test(segment)).join('.');
  const index = segments.findIndex((segment) => /^\d+$/.test(segment));
  const key = type ? `${type}.${bare}` : bare;
  const field =
    (rest === '' ? 'Bloco' : undefined) ??
    BLOCK_FIELD_LABELS[key] ??
    LEAF_LABELS[segments[segments.length - 1]] ??
    bare;
  // `map.items.0` is a line of a list of strings, not an item of a list.
  const isItem = index >= 0 && segments.length > index + 1;
  const line = index >= 0 && !isItem ? ` ${Number(segments[index]) + 1}` : '';
  return {
    item: isItem ? Number(segments[index]) + 1 : null,
    field: `${field || 'Conteúdo'}${line}`,
  };
}

const SIDE_NAME = ['esquerda', 'direita'] as const;

function describeRowPath(segments: string[]): IDescribed {
  const section = 'Organizar a home';
  const row = Number(segments[1]);
  const rowName = Number.isInteger(row) ? `Linha ${row + 1}` : 'Linhas da home';
  if (segments.length <= 2) return { section, item: null, field: rowName };
  if (segments[2] === 'blocks' && segments.length === 4) {
    const side = SIDE_NAME[Number(segments[3])] ?? '';
    return { section, item: null, field: `${rowName} · ${side} (vazio)` };
  }
  const leaf =
    segments[2] === 'kind'
      ? 'Tipo'
      : segments[2] === 'id'
        ? 'Identificador'
        : 'Blocos';
  return { section, item: null, field: `${rowName} · ${leaf}` };
}

/**
 * "Aventuras 2 › Item 2 · Resumo": block (or section), item number and field
 * for a path. The block name carries an ordinal only when its type repeats.
 */
export function describePath(
  rawPath: string,
  content?: IPortalContent | null
): IDescribed {
  const path = normalizePath(rawPath);
  const segments = path.split('.');

  if (segments[0] === 'rows') {
    const parsed = parseBlockPath(path);
    const block = parsed
      ? content?.rows[parsed.row]?.blocks[parsed.side]
      : undefined;
    if (parsed && block) {
      const { item, field } = describeInBlock(block.type, parsed.rest);
      return {
        section: blockNames(content!).get(block.id) ?? 'Bloco',
        item,
        field,
      };
    }
    return describeRowPath(segments);
  }

  const id = sectionOfPath(path, content);
  // Menu dialogs are a record: `sections.<key>.title`, no index.
  const dialogKey = segments[0] === 'sections' ? segments[1] : undefined;
  const lookup =
    dialogKey === undefined
      ? segments
      : ['sections', '*', ...segments.slice(2)];
  const index = lookup.findIndex((segment) => /^\d+$/.test(segment));
  const bare = lookup.filter((segment) => !/^\d+$/.test(segment)).join('.');
  const field =
    FIELD_LABELS[bare] ?? LEAF_LABELS[lookup[lookup.length - 1]] ?? bare;
  // `hero.lines.0` is a line of a list of strings, not an item of a list.
  const isItem = index >= 0 && lookup.length > index + 1;
  const line = index >= 0 && !isItem ? ` ${Number(lookup[index]) + 1}` : '';
  return {
    section: id ? screenName(id, content) : 'Conteúdo',
    item: isItem ? Number(lookup[index]) + 1 : null,
    field: `${dialogKey ? `Diálogo ${dialogKey} · ` : ''}${field || 'Conteúdo'}${line}`,
  };
}

export function labelOfPath(
  path: string,
  content?: IPortalContent | null
): string {
  const { item, field } = describePath(path, content);
  return item === null ? field : `Item ${item} · ${field}`;
}

// ── Diff between two contents (conflict dialog, "what changed") ───────

export interface IDiffRow {
  key: string;
  label: string;
  theirs: unknown;
  mine: unknown;
}

/** "A / B + C": rows in order, pairs joined by "+", only blocks in `common`. */
function arrangement(
  content: IPortalContent,
  common: ReadonlySet<string>,
  names: ReadonlyMap<string, string>
): string {
  return content.rows
    .map((row) =>
      row.blocks
        .filter((b): b is IPortalBlock => b !== null && common.has(b.id))
        .map((b) => names.get(b.id) ?? b.id)
        .join(' + ')
    )
    .filter((line) => line !== '')
    .join(' / ');
}

const blockMap = (content: IPortalContent) =>
  new Map(listBlocks(content).map(({ block }) => [block.id, block] as const));

const withoutRows = (content: IPortalContent) => ({
  ...content,
  rows: undefined,
});

/**
 * What differs between the other person's draft (`theirs`) and the form
 * (`mine`), matching blocks by id: the order of the home, blocks added or
 * removed, and the fields of each block that exists in both.
 */
export function diffPortal(
  theirs: IPortalContent,
  mine: IPortalContent
): IDiffRow[] {
  const out: IDiffRow[] = [];
  for (const path of diffPaths(withoutRows(theirs), withoutRows(mine))) {
    const clean = normalizePath(path);
    out.push({
      key: clean,
      label: `${describePath(clean, mine).section} › ${labelOfPath(clean, mine)}`,
      theirs: getValue(theirs, clean),
      mine: getValue(mine, clean),
    });
  }

  const a = blockMap(theirs);
  const b = blockMap(mine);
  const namesA = blockNames(theirs);
  const namesB = blockNames(mine);
  const common = new Set([...a.keys()].filter((id) => b.has(id)));

  const before = arrangement(theirs, common, namesB);
  const after = arrangement(mine, common, namesB);
  if (before !== after) {
    out.push({
      key: 'rows',
      label: 'Ordem da home',
      theirs: before,
      mine: after,
    });
  }
  for (const [id] of b) {
    if (!a.has(id)) {
      out.push({
        key: `add:${id}`,
        label: `Bloco ${namesB.get(id)} adicionado`,
        theirs: '(não existe)',
        mine: '(bloco novo)',
      });
    }
  }
  for (const [id] of a) {
    if (!b.has(id)) {
      out.push({
        key: `remove:${id}`,
        label: `Bloco ${namesA.get(id)} removido`,
        theirs: '(existe)',
        mine: '(removido)',
      });
    }
  }
  for (const id of common) {
    for (const rel of diffPaths(a.get(id), b.get(id))) {
      const name = namesB.get(id) ?? id;
      out.push({
        key: `${id}:${rel}`,
        label: `${name} › ${labelInBlock(b.get(id)!, rel)}`,
        theirs: getValue(a.get(id), rel),
        mine: getValue(b.get(id), rel),
      });
    }
  }
  return out;
}

function labelInBlock(block: IPortalBlock, rel: string): string {
  const { item, field } = describeInBlock(block.type, rel);
  return item === null ? field : `Item ${item} · ${field}`;
}

function getValue(source: unknown, path: string): unknown {
  let current: unknown = source;
  if (path === '') return current;
  for (const key of path.split('.')) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export interface IChangedScreens {
  /** Screens whose content differs (fixed sections and `bloco:<id>`). */
  ids: Set<PortalScreenId>;
  /** Readable names, for "alterações em X, Y e Z". */
  names: string[];
  /** The order/arrangement of the blocks changed. */
  orderChanged: boolean;
}

/**
 * Screens that differ between `content` and `base`, by block id: fixed
 * sections, blocks changed/added/removed, and the order of the home.
 */
export function changedScreens(
  content: IPortalContent,
  base: IPortalContent
): IChangedScreens {
  const ids = new Set<PortalScreenId>();
  const names: string[] = [];
  for (const section of PORTAL_SECTIONS) {
    if (section.keys.some((key) => !sameJson(content[key], base[key]))) {
      ids.add(section.id);
      names.push(section.name);
    }
  }
  const now = blockMap(content);
  const was = blockMap(base);
  const namesNow = blockNames(content);
  const namesWas = blockNames(base);
  const common = new Set([...now.keys()].filter((id) => was.has(id)));
  if (
    arrangement(content, common, namesNow) !==
    arrangement(base, common, namesNow)
  ) {
    ids.add('organizar');
    names.push('Ordem da home');
  }
  for (const [id, block] of now) {
    if (!was.has(id)) {
      ids.add(blockScreen(id));
      names.push(`${namesNow.get(id)} (novo)`);
    } else if (!sameJson(block, was.get(id))) {
      ids.add(blockScreen(id));
      names.push(namesNow.get(id) ?? id);
    }
  }
  for (const id of was.keys()) {
    if (!now.has(id)) names.push(`${namesWas.get(id)} (removido)`);
  }
  return { ids, names, orderChanged: ids.has('organizar') };
}
