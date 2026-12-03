'use client';

import { useEffect, useState } from 'react';
import { portalCall } from './api';
import { editorFailureMessage } from './editorsLogic';
import type { RemoteStatus } from './useRevisions';

export interface IPortalEditorRow {
  username: string;
  addedBy: string;
  /** ISO date. */
  addedAt: string;
}

interface IState {
  status: RemoteStatus;
  owners: string[];
  editors: IPortalEditorRow[];
}

export type EditorChange = { ok: true } | { ok: false; message: string };

const isRows = (value: unknown): value is IPortalEditorRow[] =>
  Array.isArray(value);

/** Who can edit the portal (owners are fixed; the editors are managed here). */
export const useEditors = (enabled: boolean) => {
  const [state, setState] = useState<IState>({
    status: 'loading',
    owners: [],
    editors: [],
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    portalCall('GET', '/api/portal/editors').then((api) => {
      if (cancelled) return;
      if (
        api.status === 200 &&
        Array.isArray(api.data?.owners) &&
        isRows(api.data.editors)
      ) {
        setState({
          status: 'ready',
          owners: api.data.owners as string[],
          editors: api.data.editors,
        });
      } else {
        setState((prev) =>
          prev.status === 'ready'
            ? prev
            : { status: 'error', owners: [], editors: [] }
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, attempt]);

  const retry = () => {
    setState({ status: 'loading', owners: [], editors: [] });
    setAttempt((value) => value + 1);
  };

  const change = async (
    method: 'POST' | 'DELETE',
    username: string
  ): Promise<EditorChange> => {
    const api = await portalCall(method, '/api/portal/editors', { username });
    if (
      (api.status === 200 || api.status === 201) &&
      isRows(api.data?.editors)
    ) {
      const editors = api.data.editors;
      setState((prev) => ({ ...prev, editors }));
      return { ok: true };
    }
    return {
      ok: false,
      message: editorFailureMessage(
        api.status,
        api.data?.error,
        method === 'POST' ? 'add' : 'remove'
      ),
    };
  };

  return {
    status: state.status,
    owners: state.owners,
    editors: state.editors,
    retry,
    add: (username: string) => change('POST', username),
    remove: (username: string) => change('DELETE', username),
  };
};

export type PortalEditorsApi = ReturnType<typeof useEditors>;
