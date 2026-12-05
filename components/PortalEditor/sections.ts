import type {
  IPortalBlock,
  IPortalContent,
  PortalBlockType,
} from '@/db/portal/portal';
import { PORTAL_ONLINE, PORTAL_SPOTLIGHT } from '@/lib/portalLimits';
import { newItemId } from './listOps';
import { normalizePath } from './paths';

// The index of the editor. The fixed sections (top, menu, dialogs, footer) are
// listed here; the home is a list of blocks read from `content.rows`, so every
// block is a section of its own (`bloco:<id>`).

export type PortalFixedId = 'topo' | 'menu' | 'dialogos' | 'rodape';
export type PortalSectionId = PortalFixedId;

export type PortalBlockScreen = `bloco:${string}`;

/**
 * Anything the editor can point at: a fixed section, one block, the core of the
 * home (`organizar`: its rows and empty slots, the "Núcleo" group) or one of the
 * two separate pages (`historico`, `editores`). The first three live in the
 * main stack and are scrolled to; the last two replace the stack.
 */
export type PortalScreenId =
  PortalFixedId | 'organizar' | 'historico' | 'editores' | PortalBlockScreen;

export type PortalGroupId = 'top' | 'end';

export interface IPortalSectionDef {
  id: PortalFixedId;
  group: PortalGroupId;
  name: string;
  description: string;
  /** Top-level keys of the content this section edits. */
  keys: readonly (keyof IPortalContent)[];
  /** Number shown in the index (list length), when the section is a list. */
  count?: (content: IPortalContent) => number;
}

export const PORTAL_GROUPS: readonly { id: PortalGroupId; name: string }[] = [
  { id: 'top', name: 'Topo da página' },
  { id: 'end', name: 'Fixo no fim' },
];

export const PORTAL_SECTIONS: readonly IPortalSectionDef[] = [
  {
    id: 'topo',
    group: 'top',
    name: 'Topo e hero',
    description: 'Logo, nome e a imagem grande do alto da home.',
    keys: ['logo', 'eyebrow', 'hero'],
  },
  {
    id: 'menu',
    group: 'top',
    name: 'Menu',
    description:
      'Itens da barra do topo. Um item pode navegar ou abrir um diálogo.',
    keys: ['nav'],
    count: (c) => c.nav.length,
  },
  {
    id: 'dialogos',
    group: 'end',
    name: 'Diálogos do menu',
    description: 'Janelas que alguns itens do menu abrem, em vez de navegar.',
    keys: ['sections'],
    count: (c) => Object.keys(c.sections).length,
  },
  {
    id: 'rodape',
    group: 'end',
    name: 'Rodapé e redes',
    description: 'Citação, imagem do rodapé e links das redes.',
    keys: ['footer', 'socials'],
    count: (c) => c.socials.length,
  },
];

export const sectionById = (id: PortalFixedId): IPortalSectionDef =>
  PORTAL_SECTIONS.find((section) => section.id === id)!;

const SECTION_OF_KEY = new Map<string, PortalFixedId>(
  PORTAL_SECTIONS.flatMap((section) =>
    section.keys.map((key) => [key as string, section.id] as const)
  )
);

// ── Block types ───────────────────────────────────────────────────

type BlockOf<T extends PortalBlockType> = Extract<IPortalBlock, { type: T }>;
type ItemOf<T extends PortalBlockType> =
  BlockOf<T> extends {
    items: (infer I)[];
  }
    ? I
    : never;
/** A block without its identity: what the "blank" of each type produces. */
type BlankBlock<T extends PortalBlockType> = Omit<BlockOf<T>, 'id' | 'type'>;

export interface IBlockDef<T extends PortalBlockType> {
  /** Name shown in the index and in error links. */
  name: string;
  description: string;
  /** Base of the block id (`aventuras`, `aventuras-2`...). */
  idPrefix: string;
  /** A block with one empty item and the default titles of the type. */
  blank: () => BlankBlock<T>;
  /** One empty item (lists only; the map has plain-text lines). */
  blankItem?: () => Omit<ItemOf<T>, 'id'>;
}

const manual = { mode: 'manual' } as const;

// The current "Crepúsculo" plot of the forum; the closing call is the tagline.
const SPOTLIGHT_PLOT_TEXT = [
  'Após dois anos de isolamento, a barreira mágica que selava a cidade portuária de Kokar começou a ruir. O que antes era uma quarentena contra a invasão vampírica tornou-se uma fresta para o caos: as criaturas já escapam das ruínas e avançam pelo continente Salazar.',
  'O perigo atinge um ponto crítico com a aproximação de uma frota de Amazonas. Sem saber da queda da cidade, elas pretendem atracar em Kokar. Se os vampiros tomarem seu sangue guerreiro, a linhagem se espalhará além do mar, condenando também a ilha das Amazonas.',
  'Diante do desastre iminente, Stan, o estrategista do Império, convoca todos os aventureiros e tropas. O objetivo é claro: marchar contra o porto, interceptar o navio e retomar Kokar.',
].join('\n\n');

export const PORTAL_BLOCK_DEFS: { [T in PortalBlockType]: IBlockDef<T> } = {
  steps: {
    name: 'Guia do jogador',
    description: 'Os passos para quem chega. Com o Guia no alto, fica no hero.',
    idPrefix: 'guia',
    blankItem: () => ({
      symbol: '◇',
      title: '',
      subtitle: '',
      copy: '',
      action: { label: '', href: '' },
      image: '',
    }),
    blank: () => ({
      source: manual,
      title: 'Comece sua jornada',
      label: 'Guia do jogador',
      items: [
        {
          id: newItemId('step'),
          ...PORTAL_BLOCK_DEFS.steps.blankItem!(),
        },
      ],
    }),
  },
  regions: {
    name: 'Regiões',
    description: 'Cards de “Destaques do mundo”.',
    idPrefix: 'mundo',
    blankItem: () => ({
      symbol: '◇',
      title: '',
      subtitle: '',
      copy: '',
      image: '',
      tone: 'slate',
    }),
    blank: () => ({
      source: manual,
      title: 'Destaques do mundo',
      label: 'Destaques do mundo',
      items: [
        {
          id: newItemId('region'),
          ...PORTAL_BLOCK_DEFS.regions.blankItem!(),
        },
      ],
    }),
  },
  quests: {
    name: 'Aventuras',
    description: 'Mural de aventuras em destaque.',
    idPrefix: 'aventuras',
    blankItem: () => ({
      symbol: '⚔',
      title: '',
      status: '',
      copy: '',
      preview: '',
      image: '',
    }),
    blank: () => ({
      source: manual,
      heading: {
        icon: '⚔︎',
        title: 'Aventuras em destaque',
        action: 'Ver todas',
        indexTitle: 'Aventuras em destaque',
      },
      items: [
        { id: newItemId('quest'), ...PORTAL_BLOCK_DEFS.quests.blankItem!() },
      ],
    }),
  },
  news: {
    name: 'Notícias',
    description: 'Notícias e atualizações, da mais nova para a mais antiga.',
    idPrefix: 'noticias',
    blankItem: () => ({ date: '', title: '', copy: '', image: '' }),
    blank: () => ({
      source: manual,
      heading: {
        icon: '▤',
        title: 'Notícias e atualizações',
        action: 'Ver avisos',
        indexTitle: 'Notícias e atualizações',
      },
      items: [
        { id: newItemId('news'), ...PORTAL_BLOCK_DEFS.news.blankItem!() },
      ],
    }),
  },
  characters: {
    name: 'Personagens',
    description: 'Personagens em foco.',
    idPrefix: 'personagens',
    blankItem: () => ({
      symbol: '◇',
      title: '',
      role: '',
      copy: '',
      image: '',
    }),
    blank: () => ({
      source: manual,
      heading: {
        icon: '♙',
        title: 'Personagens em foco',
        action: 'Ver mais',
        indexTitle: 'Personagens em foco',
      },
      label: 'Personagens em foco',
      items: [
        {
          id: newItemId('char'),
          ...PORTAL_BLOCK_DEFS.characters.blankItem!(),
        },
      ],
    }),
  },
  events: {
    name: 'Eventos',
    description: 'Próximos eventos, em ordem de data.',
    idPrefix: 'eventos',
    blankItem: () => ({
      day: '',
      month: 'JAN',
      title: '',
      subtitle: '',
      copy: '',
      image: '',
    }),
    blank: () => ({
      source: manual,
      heading: {
        icon: '▦',
        title: 'Próximos eventos',
        action: 'Ver calendário',
        indexTitle: 'Calendário de eventos',
      },
      items: [
        { id: newItemId('event'), ...PORTAL_BLOCK_DEFS.events.blankItem!() },
      ],
    }),
  },
  topics: {
    name: 'Postagens',
    description: 'Últimas postagens do fórum, digitadas à mão.',
    idPrefix: 'postagens',
    blankItem: () => ({
      icon: '◇',
      category: '',
      label: '',
      title: '',
      author: '',
      copy: '',
      replies: 0,
      views: 0,
      lastPoster: '',
      lastWhen: '',
    }),
    blank: () => ({
      source: manual,
      heading: {
        icon: '◈',
        title: 'Últimas postagens',
        action: 'Ver mensagens',
        indexTitle: 'Últimas postagens',
      },
      items: [
        { id: newItemId('topic'), ...PORTAL_BLOCK_DEFS.topics.blankItem!() },
      ],
    }),
  },
  map: {
    name: 'Mapa',
    description: 'O card do atlas, com uma lista curta e um botão.',
    idPrefix: 'mapa',
    blank: () => ({
      image: '',
      eyebrow: '',
      title: 'Mapa',
      items: [''],
      action: { label: '', href: '' },
    }),
  },
  spotlight: {
    name: 'Mesa da trama',
    description: 'Trama em curso, mensagens recentes do fórum e anúncios.',
    idPrefix: 'mesa',
    blankItem: () => ({ image: '', alt: '', href: null }),
    blank: () => ({
      plot: {
        show: true,
        label: 'Trama em curso',
        title: 'Crepúsculo',
        text: SPOTLIGHT_PLOT_TEXT,
        tagline: 'O tempo está acabando. A caçada começou.',
      },
      recent: {
        show: true,
        label: 'Últimas mensagens',
        feed: 'recentes',
        limit: PORTAL_SPOTLIGHT.recentDefault,
        pairLimit: PORTAL_SPOTLIGHT.pairDefault,
        exclude: [],
        shortcuts: ['mine', 'unanswered'],
      },
      // Off until the first poster is uploaded (images must be the app's own).
      ads: { show: false, label: 'Anúncios' },
      items: [],
    }),
  },
  online: {
    name: 'Quem está no fórum',
    description: 'Quem está online agora, nas últimas 24 horas e o recorde.',
    idPrefix: 'online',
    blank: () => ({
      // No "Ver todas" button: the block has no index window.
      heading: {
        icon: '◈',
        title: 'Quem está no fórum',
        action: '',
        indexTitle: '',
      },
      show: { now: true, last24h: true, record: true, totals: true },
      limit: PORTAL_ONLINE.limit.default,
    }),
  },
};

export const isBlockType = (value: unknown): value is PortalBlockType =>
  typeof value === 'string' && Object.hasOwn(PORTAL_BLOCK_DEFS, value);

// ── Reading the blocks of a content ───────────────────────────────

export interface IListedBlock {
  block: IPortalBlock;
  rowId: string;
  /** Index of the row. */
  row: number;
  /** 0 = left (or the only block), 1 = right. */
  side: 0 | 1;
}

/** Blocks in reading order (row, then side); empty slots are skipped. */
export function listBlocks(content: IPortalContent): IListedBlock[] {
  return content.rows.flatMap((row, rowIndex) =>
    row.blocks.flatMap((block, side) =>
      block
        ? [{ block, rowId: row.id, row: rowIndex, side: side as 0 | 1 }]
        : []
    )
  );
}

/**
 * Readable name of every block: the type name, plus an ordinal (in reading
 * order) only when the type appears more than once.
 */
export function blockNames(content: IPortalContent): Map<string, string> {
  const listed = listBlocks(content);
  const total = new Map<string, number>();
  for (const { block } of listed) {
    total.set(block.type, (total.get(block.type) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const names = new Map<string, string>();
  for (const { block } of listed) {
    const n = (seen.get(block.type) ?? 0) + 1;
    seen.set(block.type, n);
    const base = PORTAL_BLOCK_DEFS[block.type].name;
    names.set(
      block.id,
      (total.get(block.type) ?? 0) > 1 ? `${base} ${n}` : base
    );
  }
  return names;
}

export const blockScreen = (id: string): PortalBlockScreen => `bloco:${id}`;

export const blockIdOfScreen = (screen: string): string | null =>
  screen.startsWith('bloco:') ? screen.slice('bloco:'.length) : null;

// ── Paths ─────────────────────────────────────────────────────────

const BLOCK_PATH = /^rows\.(\d+)\.blocks\.(\d+)(?:\.(.*))?$/;

/** `rows.2.blocks.1.items.0.title` -> its parts, or null for any other path. */
export function parseBlockPath(
  path: string
): { row: number; side: number; rest: string } | null {
  const match = BLOCK_PATH.exec(normalizePath(path));
  return match
    ? { row: Number(match[1]), side: Number(match[2]), rest: match[3] ?? '' }
    : null;
}

/**
 * The screen a validation path belongs to (null: nothing in the index). A path
 * in a block goes to `bloco:<id>`; an empty slot or a row (no block to open)
 * goes to the arrangement screen.
 */
export function sectionOfPath(
  path: string,
  content?: IPortalContent | null
): PortalScreenId | null {
  const normalized = normalizePath(path);
  const head = normalized.split('.')[0];
  if (head === 'rows') {
    const parsed = parseBlockPath(normalized);
    const block = parsed
      ? content?.rows[parsed.row]?.blocks[parsed.side]
      : undefined;
    return block ? blockScreen(block.id) : 'organizar';
  }
  return SECTION_OF_KEY.get(head) ?? null;
}

/** Name of the screen (index entry, error link). */
export function screenName(
  screen: PortalScreenId,
  content?: IPortalContent | null
): string {
  const id = blockIdOfScreen(screen);
  if (id !== null) return (content && blockNames(content).get(id)) || 'Bloco';
  if (screen === 'organizar') return 'Organizar a home';
  if (screen === 'historico') return 'Histórico';
  if (screen === 'editores') return 'Editores';
  return sectionById(screen as PortalFixedId).name;
}

export interface IAnchorSuggestion {
  value: string;
  label: string;
}

/**
 * Anchors the links can point to: the top of the page, every block ("Notícias
 * 2 (#noticias-2)") and, when a nav item may open a dialog, the dialogs.
 */
export const portalAnchorSuggestions = (
  content: IPortalContent
): readonly IAnchorSuggestion[] => {
  const names = blockNames(content);
  return [
    { value: '#inicio', label: 'Início (#inicio)' },
    ...listBlocks(content).map(({ block }) => ({
      value: `#${block.id}`,
      label: `${names.get(block.id)} (#${block.id})`,
    })),
    ...Object.entries(content.sections).map(([key, section]) => ({
      value: `#${key}`,
      label: `${section.title || key} (#${key})`,
    })),
  ];
};
