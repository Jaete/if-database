import type { IPortalContent } from '@/db/portal/portal';
import { PORTAL_ANCHORS, PORTAL_HOME_COUNTS } from '@/lib/portalLimits';
import { normalizePath } from './paths';

// The index of the editor. Adding a section here (plus its form in
// SectionForm) is all a new section needs: state, counts, dots and error
// badges are driven by `keys`.

export type PortalSectionId =
  | 'topo'
  | 'menu'
  | 'dialogos'
  | 'guia'
  | 'regioes'
  | 'aventuras'
  | 'noticias'
  | 'personagens'
  | 'eventos'
  | 'postagens'
  | 'mapa'
  | 'rodape'
  | 'titulos';

/** What the main area can show: a section or one of the two other screens. */
export type PortalScreenId = PortalSectionId | 'historico' | 'editores';

export type PortalGroupId = 'top' | 'home' | 'end' | 'all';

export interface IPortalSectionDef {
  id: PortalSectionId;
  group: PortalGroupId;
  name: string;
  description: string;
  /** Top-level keys of the content this section edits. */
  keys: readonly (keyof IPortalContent)[];
  /** Number shown in the index (list length), when the section is a list. */
  count?: (content: IPortalContent) => number;
  /** How many items the home shows (lists that are cut). */
  homeCount?: number;
}

export const PORTAL_GROUPS: readonly { id: PortalGroupId; name: string }[] = [
  { id: 'top', name: 'Fixos no topo' },
  { id: 'home', name: 'Blocos da home' },
  { id: 'end', name: 'Fixos no fim' },
  { id: 'all', name: 'Em toda a página' },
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
    group: 'top',
    name: 'Diálogos do menu',
    description: 'Janelas que alguns itens do menu abrem, em vez de navegar.',
    keys: ['sections'],
    count: (c) => Object.keys(c.sections).length,
  },
  {
    id: 'guia',
    group: 'home',
    name: 'Guia do jogador',
    description: 'Os passos ao lado do hero, abaixo de “Comece sua jornada”.',
    keys: ['steps'],
    count: (c) => c.steps.length,
    homeCount: PORTAL_HOME_COUNTS.steps,
  },
  {
    id: 'regioes',
    group: 'home',
    name: 'Regiões',
    description: 'Cards de “Destaques do mundo”.',
    keys: ['regions'],
    count: (c) => c.regions.length,
    homeCount: PORTAL_HOME_COUNTS.regions,
  },
  {
    id: 'aventuras',
    group: 'home',
    name: 'Aventuras',
    description: 'Mural de aventuras em destaque.',
    keys: ['quests'],
    count: (c) => c.quests.length,
    homeCount: PORTAL_HOME_COUNTS.quests,
  },
  {
    id: 'noticias',
    group: 'home',
    name: 'Notícias',
    description: 'Notícias e atualizações, da mais nova para a mais antiga.',
    keys: ['news'],
    count: (c) => c.news.length,
    homeCount: PORTAL_HOME_COUNTS.news,
  },
  {
    id: 'personagens',
    group: 'home',
    name: 'Personagens',
    description: 'Personagens em foco.',
    keys: ['characters'],
    count: (c) => c.characters.length,
    homeCount: PORTAL_HOME_COUNTS.characters,
  },
  {
    id: 'eventos',
    group: 'home',
    name: 'Eventos',
    description: 'Próximos eventos, em ordem de data.',
    keys: ['events'],
    count: (c) => c.events.length,
    homeCount: PORTAL_HOME_COUNTS.events,
  },
  {
    id: 'postagens',
    group: 'home',
    name: 'Postagens',
    description: 'Últimas postagens do fórum, digitadas à mão.',
    keys: ['topics'],
    count: (c) => c.topics.length,
    homeCount: PORTAL_HOME_COUNTS.topics,
  },
  {
    id: 'mapa',
    group: 'home',
    name: 'Mapa',
    description: 'O card do atlas no fim da home.',
    keys: ['map'],
  },
  {
    id: 'rodape',
    group: 'end',
    name: 'Rodapé e redes',
    description: 'Citação, imagem do rodapé e links das redes.',
    keys: ['footer', 'socials'],
    count: (c) => c.socials.length,
  },
  {
    id: 'titulos',
    group: 'all',
    name: 'Títulos das seções',
    description:
      'Títulos, botões “Ver todas” e rótulos que aparecem em vários blocos.',
    keys: ['journeyTitle', 'worldTitle', 'labels', 'headings'],
  },
];

export const sectionById = (id: PortalSectionId): IPortalSectionDef =>
  PORTAL_SECTIONS.find((section) => section.id === id)!;

const SECTION_OF_KEY = new Map<string, PortalSectionId>(
  PORTAL_SECTIONS.flatMap((section) =>
    section.keys.map((key) => [key as string, section.id] as const)
  )
);

/** The section a validation path belongs to (null: nothing in the index). */
export const sectionOfPath = (path: string): PortalSectionId | null =>
  SECTION_OF_KEY.get(normalizePath(path).split('.')[0]) ?? null;

/** Anchors the links can point to: the home's, plus the menu dialogs. */
export const portalAnchorSuggestions = (
  content: IPortalContent
): readonly string[] => [
  ...PORTAL_ANCHORS,
  ...Object.keys(content.sections).map((key) => `#${key}`),
];
