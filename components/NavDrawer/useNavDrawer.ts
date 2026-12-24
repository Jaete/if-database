'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';

import { useAuth } from '@/app/context/AuthContext';

export const NAV_ITEMS = [
  { href: '/', label: 'Início' },
  { href: '/monsters', label: 'Bestiário' },
  { href: '/citizens', label: 'Cidadãos' },
  { href: '/players', label: 'Jogadores' },
  { href: '/classes', label: 'Classes' },
  { href: '/races', label: 'Raças' },
  { href: '/spells', label: 'Grimório' },
  { href: '/talents', label: 'Talentos' },
  { href: '/items', label: 'Itens' },
  { href: '/avisos', label: 'Avisos' },
  { href: '/contas', label: 'Contas' },
] as const;

export const useNavDrawer = () => {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const closeDrawer = () => {
    window.dispatchEvent(
      new CustomEvent('nav-drawer:close', { bubbles: true })
    );
  };

  const navItems: readonly { href: string; label: string }[] = [
    ...NAV_ITEMS,
    ...(user?.canUseQuestions ? [{ href: '/duvidas', label: 'Dúvidas' }] : []),
    ...(user?.canManageAdventures
      ? [{ href: '/aventuras', label: 'Aventuras' }]
      : []),
    ...(user?.canSeeLinkedAccounts
      ? [{ href: '/contas-vinculadas', label: 'Contas vinculadas' }]
      : []),
    ...(user?.canEditPortal ? [{ href: '/cms/portal', label: 'Portal' }] : []),
  ];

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

  return { user, navItems, isActive, closeDrawer, handleLogout, isLoggingOut };
};
