import type { ComponentType, SVGProps } from 'react';

import type { PortalViewer } from '@/db/portal/portal';

import {
  BookBookmarkIcon,
  DoorOpenIcon,
  FileLinesIcon,
  FoldedMapIcon,
  HandSparklesIcon,
  HomeIcon,
  MailOpenIcon,
  PawIcon,
  PowerOffIcon,
  SearchIcon,
  SlidersIcon,
  SunIcon,
  UserNurseIcon,
  UserPlusIcon,
  UsersIcon,
} from '../../Icons';

export interface IHeaderItem {
  id: string;
  label: string;
  // Forum path; Ctrl/middle click still follows it on viewer items.
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  // Opens this app embed in a modal instead of navigating (like header-modal.js).
  viewer?: PortalViewer;
  // "Sair": the forum page knows the session key the logout link needs.
  logout?: true;
  // The forum paints "Registrar-se" in its hover color.
  highlight?: true;
}

// Forumeiros' default avatar, shown to visitors and members without one.
export const BLANK_AVATAR = 'https://2img.net/i/fa/invision/pp-blank-thumb.png';

// Same links as the forum's top bar (GENERATED_NAV_BAR + the custom menu).
const SEARCH_ITEM: IHeaderItem = {
  id: 'procurar',
  label: 'Procurar',
  href: '/search',
  icon: SearchIcon,
};

// The account menu lives on the forum pages (conta-switcher.js).
const ACCOUNTS_HREF = '/forum#ifdb-contas';

export const ACCOUNT_ITEMS: Record<'in' | 'out', IHeaderItem[]> = {
  in: [
    { id: 'inicio', label: 'Início', href: '/', icon: HomeIcon },
    SEARCH_ITEM,
    {
      id: 'editar',
      label: 'Editar',
      href: '/profile?mode=editprofile',
      icon: SlidersIcon,
    },
    {
      id: 'mensagens',
      label: 'Mensagens',
      href: '/privmsg?folder=inbox',
      icon: MailOpenIcon,
    },
    {
      id: 'contas',
      label: 'Contas',
      href: ACCOUNTS_HREF,
      icon: UsersIcon,
    },
    {
      id: 'sair',
      label: 'Sair',
      href: '/login?logout=1',
      icon: DoorOpenIcon,
      logout: true,
    },
  ],
  out: [
    { id: 'inicio', label: 'Início', href: '/', icon: HomeIcon },
    SEARCH_ITEM,
    {
      id: 'registrar',
      label: 'Registrar-se',
      href: '/register',
      icon: UserPlusIcon,
      highlight: true,
    },
    {
      id: 'entrar',
      label: 'Conectar-se',
      href: '/login',
      icon: PowerOffIcon,
    },
  ],
};

export const SITE_ITEMS: IHeaderItem[] = [
  { id: 'sistema', label: 'Sistema', href: '/f1-', icon: BookBookmarkIcon },
  { id: 'fichas', label: 'Fichas', href: '/f2-', icon: FileLinesIcon },
  {
    id: 'racas',
    label: 'Raças',
    href: '/f27-',
    icon: PawIcon,
    viewer: 'races',
  },
  {
    id: 'classes',
    label: 'Classes',
    href: '/classes',
    icon: UserNurseIcon,
    viewer: 'classes',
  },
  {
    id: 'magias',
    label: 'Magias',
    href: '/f26-',
    icon: HandSparklesIcon,
    viewer: 'spells',
  },
  {
    id: 'divindades',
    label: 'Divindades',
    href: '/t72-deuses',
    icon: SunIcon,
    viewer: 'pantheon',
  },
  { id: 'narracoes', label: 'Narrações', href: '/c3-', icon: FoldedMapIcon },
];

// Links of the "Ações rápidas" menu.
export const QUICK_LINKS = {
  mine: { label: 'Meus posts', href: '/search?search_id=egosearch' },
  unanswered: {
    label: 'Tópicos sem resposta',
    href: '/search?search_id=unanswered',
  },
  accounts: { label: 'Trocar de conta', href: ACCOUNTS_HREF },
};
