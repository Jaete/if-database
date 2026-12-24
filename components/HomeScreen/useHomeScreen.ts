'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/app/context/AuthContext';
import type { IHomeSummary } from '@/lib/homeSummary';
import { isNavGroup, navEntriesFor } from '@/lib/navEntries';

export const useHomeScreen = (summary: IHomeSummary | null) => {
  const { user, logout } = useAuth();
  const router = useRouter();
  const refreshedFor = useRef<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const groups = navEntriesFor(user).filter(isNavGroup);

  // Login, logout and account switches happen on the client, so the server
  // payload may belong to nobody or to the previous account.
  const personal =
    summary &&
    user &&
    summary.owner.username === user.username &&
    summary.owner.forumUserId === (user.forumUserId ?? null)
      ? summary
      : null;
  const staleFor =
    user && !personal ? `${user.username}|${user.forumUserId ?? ''}` : null;

  useEffect(() => {
    // Once per account: a server that cannot build the summary must not loop.
    if (!staleFor || refreshedFor.current === staleFor) return;
    refreshedFor.current = staleFor;
    router.refresh();
  }, [staleFor, router]);

  const handleLogout = async () => {
    if (isLoggingOut) return;

    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  return { user, groups, personal, handleLogout, isLoggingOut };
};
