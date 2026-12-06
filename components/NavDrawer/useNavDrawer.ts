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
    ...(user?.canEditPortal ? [{ href: '/cms/portal', label: 'Portal' }] : []),
  ];

  const isActive = (href: string) => pathname === href;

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
