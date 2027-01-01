// The app menu, shared by the NavDrawer and the home screen so they can never
// disagree. Pure: safe in client components and tests.
import type { HomePlateKey } from '../db/home/home';

export interface INavLink {
  href: string;
  label: string;
}

export interface INavGroup {
  // Stable identity (the label may be reworded).
  key: HomePlateKey;
  label: string;
  items: readonly INavLink[];
}

export type TNavEntry = INavLink | INavGroup;

// Only decide which links show; the real barrier is each page and API.
export interface INavFlags {
  canManageAdventures?: boolean;
  canSeeLinkedAccounts?: boolean;
  canEditPortal?: boolean;
  canManageMedals?: boolean;
}

export const isNavGroup = (entry: TNavEntry): entry is INavGroup =>
  'items' in entry;

const NAV_ENTRIES: readonly TNavEntry[] = [
  { href: '/', label: 'Início' },
  {
    key: 'mundo',
    label: 'Mundo',
    items: [
      { href: '/monsters', label: 'Bestiário' },
      { href: '/summons', label: 'Invocações' },
      { href: '/animals', label: 'Animais e Companheiros' },
      { href: '/citizens', label: 'Cidadãos' },
      { href: '/races', label: 'Raças' },
      { href: '/pantheon', label: 'Panteão' },
      { href: '/taverna', label: 'Taverna' },
    ],
  },
  {
    key: 'personagens',
    label: 'Personagens',
    items: [
      { href: '/players', label: 'Jogadores' },
      { href: '/classes', label: 'Classes' },
    ],
  },
  {
    key: 'compendio',
    label: 'Compêndio',
    items: [
      { href: '/spells', label: 'Grimório' },
      { href: '/talents', label: 'Talentos' },
      { href: '/items', label: 'Itens' },
    ],
  },
  {
    key: 'conta',
    label: 'Minha conta',
    items: [
      { href: '/avisos', label: 'Avisos' },
      { href: '/contas', label: 'Contas' },
    ],
  },
];

export const navEntriesFor = (
  flags?: INavFlags | null
): readonly TNavEntry[] => {
  const staffItems: INavLink[] = [
    ...(flags?.canManageAdventures
      ? [{ href: '/aventuras', label: 'Aventuras' }]
      : []),
    ...(flags?.canSeeLinkedAccounts
      ? [{ href: '/contas-vinculadas', label: 'Contas vinculadas' }]
      : []),
    ...(flags?.canEditPortal
      ? [
          { href: '/cms/portal', label: 'Portal' },
          { href: '/cms/inicio', label: 'Tela inicial' },
        ]
      : []),
    ...(flags?.canManageMedals
      ? [{ href: '/cms/medalhas', label: 'Medalhas' }]
      : []),
  ];
  return staffItems.length
    ? [
        ...NAV_ENTRIES,
        { key: 'admin', label: 'Administração', items: staffItems },
      ]
    : NAV_ENTRIES;
};
