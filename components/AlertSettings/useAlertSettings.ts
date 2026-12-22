'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import {
  discordState,
  hasKind,
  inheritedPrefs,
  isMuted,
  obsidianState,
  ofType,
  type AlertKindKey,
  type ChannelType,
  type IAlertOverview,
  type IScreenChannel,
  type IScreenNote,
} from '@/lib/alertScreen';
import { SSO_ERRORS } from '../LoginModal/useLoginModal';

export interface IUseAlertSettings {
  discordResult: string | null;
  ssoError: string | null;
  confirmed: boolean;
}

type View = 'loading' | 'page' | 'unverified' | 'verifying' | 'error';
export type NoteKey = 'top' | 'discord' | 'obsidian';
export type SaveArea = 'matrix' | 'adventures';

export type IConfirm =
  | { action: 'disconnect'; type: ChannelType }
  | { action: 'remove'; channel: IScreenChannel };

const FAILED_PROOF =
  'O código não foi encontrado no seu perfil. Confira se você está no fórum com a conta certa e tente de novo.';

const DISCORD_RESULTS: Record<string, IScreenNote> = {
  cancelado: {
    tone: 'info',
    text: 'Você saiu do Discord sem autorizar. Nada foi conectado.',
  },
  'estado-invalido': {
    tone: 'error',
    text: 'A autorização do Discord expirou. Tente conectar de novo.',
  },
  sessao: {
    tone: 'error',
    text: 'A autorização do Discord expirou. Tente conectar de novo.',
  },
  indisponivel: {
    tone: 'info',
    text: 'O bot do fórum ainda não está disponível. Tente mais tarde.',
  },
  'muitas-tentativas': {
    tone: 'error',
    text: 'Muitas tentativas. Aguarde um pouco.',
  },
  erro: {
    tone: 'error',
    text: 'Não foi possível conectar o Discord. Tente de novo.',
  },
};

async function send(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    credentials: 'include',
    ...(body
      ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || 'Não foi possível concluir. Tente de novo.');
  }
}

const channelUrl = (id: string) => `/api/alerts/channels/${id}`;

export const useAlertSettings = ({
  discordResult,
  ssoError,
  confirmed,
}: IUseAlertSettings) => {
  const { loginWithForum } = useAuth();
  const [view, setView] = useState<View>('loading');
  const [data, setData] = useState<IAlertOverview | null>(null);
  const [notes, setNotes] = useState<Partial<Record<NoteKey, IScreenNote>>>({});
  const [busy, setBusy] = useState('');
  const [saveError, setSaveError] = useState<SaveArea | null>(null);
  const [confirm, setConfirm] = useState<IConfirm | null>(null);
  const [proofError, setProofError] = useState(ssoError);
  const [announcement, setAnnouncement] = useState('');
  const dataRef = useRef<IAlertOverview | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const saving = useRef({ count: 0, failed: false });
  const focusId = useRef<string | null>(null);
  const started = useRef(false);

  // Actions move focus to what replaced the control that was used.
  useEffect(() => {
    if (!focusId.current) return;
    const target = document.getElementById(focusId.current);
    if (!target || (target as HTMLButtonElement).disabled) return;
    focusId.current = null;
    target.focus();
  });

  const say = useCallback((text: string) => {
    setAnnouncement('');
    window.setTimeout(() => setAnnouncement(text), 60);
  }, []);

  const apply = useCallback((next: IAlertOverview) => {
    dataRef.current = next;
    setData(next);
  }, []);

  const note = useCallback(
    (key: NoteKey, value: IScreenNote | undefined) => {
      setNotes((all) => ({ ...all, [key]: value }));
      if (value) say(value.text);
    },
    [say]
  );

  /** Reads everything again; null when it could not be read. */
  const refresh = useCallback(async (): Promise<IAlertOverview | null> => {
    try {
      const response = await fetch('/api/alerts/channels', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (response.status === 403) {
        setView('unverified');
        return null;
      }
      if (!response.ok) return null;
      const next = (await response.json()) as IAlertOverview;
      apply(next);
      setView('page');
      return next;
    } catch {
      return null;
    }
  }, [apply]);

  /** Gives a channel just connected the choices already made. */
  const inherit = useCallback(
    async (overview: IAlertOverview, id: string) => {
      const patch = inheritedPrefs(overview.channels, id);
      if (!patch) return;
      await send(channelUrl(id), 'PATCH', patch).catch(() => {});
      await refresh();
    },
    [refresh]
  );

  const load = useCallback(async () => {
    const next = await refresh();
    if (!next) {
      setView((v) => (v === 'unverified' ? v : 'error'));
      return null;
    }
    return next;
  }, [refresh]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // A reload must not show the result of an old navigation again.
    if (discordResult || ssoError || confirmed) {
      window.history.replaceState(null, '', '/avisos');
    }
    void load().then((next) => {
      if (!next) return;
      const [discord] = ofType(next.channels, 'discord');
      if (confirmed) {
        note('top', {
          tone: 'success',
          text: next.channels.length
            ? 'Conta do fórum confirmada.'
            : 'Conta do fórum confirmada. Agora conecte o Discord, o Obsidian ou os dois.',
        });
      }
      if (discordResult === 'conectado' && discord?.discord) {
        const all = discord.kinds.length === 4;
        note('discord', {
          tone: 'success',
          text: `Discord conectado como ${discord.discord.username}.${
            all ? ' O bot vai marcar você nos quatro avisos.' : ''
          }`,
        });
      } else if (discordResult && DISCORD_RESULTS[discordResult]) {
        note('discord', DISCORD_RESULTS[discordResult]);
      }
      if (discordResult?.startsWith('conectado') && discord) {
        void inherit(next, discord.id);
      }
    });
  }, [confirmed, discordResult, inherit, load, note, ssoError]);

  // Coming back from Discord or the forum through the history cache.
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setBusy('');
      setView((v) => (v === 'verifying' ? 'unverified' : v));
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  const retryLoad = () => {
    setView('loading');
    void load();
  };

  const confirmAccount = () => {
    try {
      loginWithForum('/avisos?confirmada=1');
      setView('verifying');
    } catch (error) {
      setProofError(null);
      note('top', { tone: 'error', text: (error as Error).message });
    }
  };

  /** Optimistic change of preferences, saved in order. */
  const save = (
    area: SaveArea,
    patches: {
      id: string;
      patch: Partial<Pick<IScreenChannel, 'kinds' | 'mutedTopicIds'>>;
    }[]
  ) => {
    const current = dataRef.current;
    if (!current || !patches.length) return;
    apply({
      ...current,
      channels: current.channels.map((c) => ({
        ...c,
        ...patches.find((p) => p.id === c.id)?.patch,
      })),
    });
    setSaveError(null);
    saving.current.count += 1;
    queue.current = queue.current.then(async () => {
      const results = await Promise.allSettled(
        patches.map((p) => send(channelUrl(p.id), 'PATCH', p.patch))
      );
      if (results.some((r) => r.status === 'rejected')) {
        saving.current.failed = true;
        setSaveError(area);
      }
      saving.current.count -= 1;
      if (saving.current.count || !saving.current.failed) return;
      saving.current.failed = false;
      // The server is the truth; without it, go back to before the change.
      if (!(await refresh())) apply(current);
    });
  };

  const toggleKind = (type: ChannelType, kind: AlertKindKey) => {
    const channels = dataRef.current?.channels ?? [];
    const on = !hasKind(channels, type, kind);
    const union = new Set(ofType(channels, type).flatMap((c) => c.kinds));
    if (on) union.add(kind);
    else union.delete(kind);
    save(
      'matrix',
      ofType(channels, type).map((c) => ({
        id: c.id,
        patch: { kinds: [...union] },
      }))
    );
  };

  const toggleAdventure = (topicId: number) => {
    const channels = dataRef.current?.channels ?? [];
    const mute = !isMuted(channels, topicId);
    save(
      'adventures',
      channels.map((c) => {
        const rest = c.mutedTopicIds.filter((id) => id !== topicId);
        return {
          id: c.id,
          patch: { mutedTopicIds: mute ? [...rest, topicId] : rest },
        };
      })
    );
  };

  const connectDiscord = () => {
    setBusy('discord-connect');
    note('discord', undefined);
    window.location.assign('/api/alerts/discord/connect');
  };

  const testDiscord = async () => {
    const overview = dataRef.current;
    if (!overview) return;
    const [channel] = ofType(overview.channels, 'discord');
    if (!channel) return;
    const wasAway = discordState(overview) === 'away';
    setBusy('discord-test');
    note('discord', undefined);
    say('Enviando teste');
    try {
      await send(`${channelUrl(channel.id)}/test`, 'POST');
      const next = await refresh();
      if (!wasAway) {
        note('discord', {
          tone: 'success',
          text: 'Teste postado no canal, com a sua marcação. Não viu? Confira se o canal aparece para você e se as notificações do servidor estão ligadas.',
        });
      } else if (next && next.discord.member !== false) {
        note('discord', {
          tone: 'success',
          text: 'Você já está no servidor. O teste saiu no canal com a sua marcação.',
        });
      } else {
        note('discord', {
          tone: 'info',
          text: 'O teste saiu no canal, mas o Discord ainda indica que a conta está fora do servidor. Confira de novo em um minuto.',
        });
      }
    } catch (error) {
      note('discord', { tone: 'error', text: (error as Error).message });
    }
    focusId.current = 'av-discord-test';
    setBusy('');
  };

  const togglePause = async (type: ChannelType) => {
    const overview = dataRef.current;
    if (!overview) return;
    const state =
      type === 'discord' ? discordState(overview) : obsidianState(overview);
    const paused = state !== 'paused';
    setBusy(`${type}-pause`);
    note(type, undefined);
    try {
      await Promise.all(
        ofType(overview.channels, type).map((c) =>
          send(channelUrl(c.id), 'PATCH', { paused })
        )
      );
      say(
        type === 'discord'
          ? `Marcações no Discord ${paused ? 'pausadas' : 'retomadas'}`
          : `Avisos no Obsidian ${paused ? 'pausados' : 'retomados'}`
      );
    } catch (error) {
      note(type, { tone: 'error', text: (error as Error).message });
    }
    await refresh();
    focusId.current = `av-${type}-pause`;
    setBusy('');
  };

  const runConfirm = async () => {
    const overview = dataRef.current;
    if (!confirm || !overview) return;
    const type =
      confirm.action === 'remove' ? confirm.channel.type : confirm.type;
    const targets =
      confirm.action === 'remove'
        ? [confirm.channel]
        : ofType(overview.channels, type);
    const last = targets.length === ofType(overview.channels, type).length;
    setBusy(`${type}-remove`);
    try {
      await Promise.all(targets.map((c) => send(channelUrl(c.id), 'DELETE')));
      await refresh();
      note(type, {
        tone: 'success',
        text:
          type === 'discord'
            ? 'Discord desconectado. O bot não marca mais você, e os dados da conta foram apagados.'
            : last
              ? 'Obsidian desconectado. Os dados deste canal foram apagados.'
              : `${targets[0].obsidian?.deviceName} removido.`,
      });
      focusId.current =
        type === 'discord'
          ? 'av-discord-connect'
          : last
            ? 'av-obsidian-pair'
            : 'av-h-obsidian';
    } catch (error) {
      await refresh();
      note(type, { tone: 'error', text: (error as Error).message });
      focusId.current = `av-h-${type}`;
    }
    setBusy('');
  };

  return {
    view,
    data,
    notes,
    busy,
    saveError,
    confirm,
    announcement,
    proofMessage: proofError
      ? proofError === 'prova_falhou'
        ? FAILED_PROOF
        : (SSO_ERRORS[proofError] ?? FAILED_PROOF)
      : null,
    say,
    note,
    refresh,
    inherit,
    retryLoad,
    confirmAccount,
    dismissProofError: () => setProofError(null),
    dismissSaveError: () => setSaveError(null),
    toggleKind,
    toggleAdventure,
    connectDiscord,
    testDiscord,
    togglePause,
    askConfirm: setConfirm,
    closeConfirm: () => setConfirm(null),
    runConfirm,
    focusOn: (id: string) => {
      focusId.current = id;
    },
  };
};
