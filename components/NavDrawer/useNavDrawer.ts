'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';

import { useAuth } from '@/app/context/AuthContext';
import { isNavGroup, navEntriesFor } from '@/lib/navEntries';

export const useNavDrawer = () => {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  // The group row that gets the focus back after leaving its subdrawer.
  const [returnedFrom, setReturnedFrom] = useState<string | null>(null);

  const closeDrawer = () => {
    window.dispatchEvent(
      new CustomEvent('nav-drawer:close', { bubbles: true })
    );
  };

  const navEntries = navEntriesFor(user);

  const openGroup = navEntries
    .filter(isNavGroup)
    .find((group) => group.key === openKey);

  const enterGroup = (key: string) => setOpenKey(key);
  const leaveGroup = () => {
    setReturnedFrom(openKey);
    setOpenKey(null);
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
