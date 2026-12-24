'use client';

import { createContext, useContext } from 'react';
import type { IKitNotes } from '@/lib/classRules/sheetNotes';

const KitNotesContext = createContext<IKitNotes | null>(null);

export const KitNotesProvider = KitNotesContext.Provider;

export const useKitNotes = () => useContext(KitNotesContext);
