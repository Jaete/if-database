'use client';

import { createContext, useContext } from 'react';

/** The message of each path that did not pass when saving. */
export const SummonFormContext = createContext<Map<string, string>>(new Map());

/** For lists, where a hook per item cannot be called. */
export const useFormErrors = () => useContext(SummonFormContext);

export const useFieldError = (path: string) => useFormErrors().get(path);
