'use client';

import { useEffect, useState } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import type { IKitNotes } from '@/lib/classRules/sheetNotes';

/**
 * Pendings and staff notes of a class 2.0 sheet, fetched only for its owner or
 * the staff. Null for everyone else, and while loading or on failure.
 */
export const useKitNotesFetch = (
  player: IPublicPlayer,
  access: { isOwner: boolean; isStaff: boolean }
): IKitNotes | null => {
  const id = String(player._id);
  const allowed = !!player.classSheet && (access.isOwner || access.isStaff);
  // Every write returns a new sheet: ask again.
  const stamp = JSON.stringify(player.classSheet ?? null);
  const [loaded, setLoaded] = useState<{ id: string; notes: IKitNotes | null }>(
    { id: '', notes: null }
  );

  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    fetch(`/api/embed/players/${id}/kit-notes`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .then((data) => {
        if (alive) setLoaded({ id, notes: data.notes });
      })
      .catch(() => {
        if (alive) setLoaded({ id, notes: null });
      });
    return () => {
      alive = false;
    };
  }, [id, allowed, stamp]);

  return allowed && loaded.id === id ? loaded.notes : null;
};
