'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';

import { useAuth } from '@/app/context/AuthContext';

interface INavLink {
  href: string;
  label: string;
}

interface INavGroup {
  label: string;
  items: INavLink[];
}

export type TNavEntry = INavLink | INavGroup;

export const isNavGroup = (entry: TNavEntry): entry is INavGroup =>
  'items' in entry;

const NAV_ENTRIES: readonly TNavEntry[] = [
  { href: '/', label: 'Início' },
  {
    label: 'Mundo',
    items: [
      { href: '/monsters', label: 'Bestiário' },
      { href: '/citizens', label: 'Cidadãos' },
      { href: '/races', label: 'Raças' },
    ],
  },
  {
    label: 'Personagens',
    items: [
      { href: '/players', label: 'Jogadores' },
      { href: '/classes', label: 'Classes' },
    ],
  },
  {
    label: 'Compêndio',
    items: [
      { href: '/spells', label: 'Grimório' },
      { href: '/talents', label: 'Talentos' },
      { href: '/items', label: 'Itens' },
    ],
  },
  {
    label: 'Minha conta',
    items: [
      { href: '/avisos', label: 'Avisos' },
      { href: '/contas', label: 'Contas' },
    ],
  },
];

export const useNavDrawer = () => {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [openLabel, setOpenLabel] = useState<string | null>(null);
  // The group row that gets the focus back after leaving its subdrawer.
  const [returnedFrom, setReturnedFrom] = useState<string | null>(null);

  const closeDrawer = () => {
    window.dispatchEvent(
      new CustomEvent('nav-drawer:close', { bubbles: true })
    );
  };

  const staffItems: INavLink[] = [
    ...(user?.canManageAdventures
      ? [{ href: '/aventuras', label: 'Aventuras' }]
      : []),
    ...(user?.canSeeLinkedAccounts
      ? [{ href: '/contas-vinculadas', label: 'Contas vinculadas' }]
      : []),
    ...(user?.canEditPortal ? [{ href: '/cms/portal', label: 'Portal' }] : []),
  ];
  const navEntries: readonly TNavEntry[] = staffItems.length
    ? [...NAV_ENTRIES, { label: 'Administração', items: staffItems }]
    : NAV_ENTRIES;

  const openGroup = navEntries
    .filter(isNavGroup)
    .find((group) => group.label === openLabel);

  const enterGroup = (label: string) => setOpenLabel(label);
  const leaveGroup = () => {
    setReturnedFrom(openLabel);
    setOpenLabel(null);
  };

  // O detalhe de uma aventura (/aventuras/<id>) também acende o item da lista.
  const isActive = (href: string) =>
    pathname === href ||
    (href === '/aventuras' && !!pathname?.startsWith('/aventuras/'));

  const handleLogout = async () => {
    if (isLoggingOut) return;

    setIsLoggingOut(true);
    try {
      await logout();
      closeDrawer();
    } finally {
      setIsLoggingOut(false);
    }
  };

  return {
    user,
    navEntries,
    openGroup,
    enterGroup,
    leaveGroup,
    returnedFrom,
    isActive,
    closeDrawer,
    handleLogout,
    isLoggingOut,
  };
};
