'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import type { IEventView } from '@/services/levelUp.service';
import type {
  IKitLevelPlan,
  IKitSealChoices,
  ILevelPlan,
  ISealChoices,
} from '@/lib/levelUp';
import type { IPickAnswers } from '@/services/pendingPicks.service';
import { xpProgress } from '@/lib/xp';
import { sheetSounds } from '@/lib/sheetSounds';
import type {
  IGrantPayload,
  IHpRollResult,
  IKitAnswers,
  ILateArchetype,
  ILevelUp,
  TPickRequest,
  ISealedInfo,
  LevelView,
} from './LevelUpContext';

/**
 * O estado da subida de nível. Fica no organismo da ficha (e não em cada tela)
 * porque XP, histórico e a tela aberta atravessam o cabeçalho, a Crônica e a
 * camada por cima da ficha.
 *
 * Todas as escritas voltam com a ficha já resolvida pelo servidor, que é o que
 * vira `player`: a tela nunca monta o resultado por conta própria.
 */

const api = (playerId: string, path: string) =>
  `/api/embed/players/${playerId}/${path}`;

async function send<T>(url: string, body: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(
      new Error(data?.error ?? 'Não foi possível concluir.'),
      { status: res.status }
    );
  }
  return data as T;
}

const isKitPlan = (body: object): body is IKitLevelPlan =>
  'edition' in body && (body as { edition?: number }).edition === 2;

export const useLevelUpState = (args: {
  player: IPublicPlayer;
  identified: boolean;
  initialHistory: IEventView[];
  onPlayer: (next: IPublicPlayer) => void;
}): ILevelUp => {
  const { player, identified, initialHistory, onPlayer } = args;
  const id = String(player._id);

  const [access, setAccess] = useState({ isStaff: false, isOwner: false });
  const [history, setHistory] = useState(initialHistory);
  const [view, setView] = useState<LevelView>('sheet');
  const [plan, setPlan] = useState<ILevelPlan | null>(null);
  const [kitPlan, setKitPlan] = useState<IKitLevelPlan | null>(null);
  const [conflict, setConflict] = useState(false);
  const [planLost, setPlanLost] = useState(false);
  // Only the answer to the last plan asked for counts.
  const planSeq = useRef(0);
  const [pickRequest, setPickRequest] = useState<TPickRequest | null>(null);
  const [sealedInfo, setSealedInfo] = useState<ISealedInfo | null>(null);
  const [grantPrefill, setGrantPrefill] =
    useState<ILevelUp['grantPrefill']>(null);
  const [editingLevel, setEditingLevel] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [accessState, setAccessState] = useState<'wait' | 'ok' | 'failed'>(
    'wait'
  );
  const [accessAttempt, setAccessAttempt] = useState(0);
  const retryAccess = useCallback(() => {
    setAccessState('wait');
    setAccessAttempt((n) => n + 1);
  }, []);

  // Quem a sessão do embed é, em relação a ESTA ficha (dono e/ou admin).
  useEffect(() => {
    if (!identified) return;
    let alive = true;
    fetch(api(id, 'level?view=access'), {
      signal: AbortSignal.timeout(60000),
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .then((data) => {
        if (!alive) return;
        setAccess(data);
        setAccessState('ok');
      })
      .catch(() => {
        if (alive) setAccessState('failed');
      });
    return () => {
      alive = false;
    };
  }, [id, identified, accessAttempt]);

  // O dono abre a ficha com nível disponível: um sino distante, mas só depois
  // do primeiro gesto dentro dela (nada toca antes).
  const ownerReady =
    access.isOwner && Number(player.level) > 0 && view === 'sheet';
  const bell = useRef(false);
  const levelNow = Number(player.level) || 1;
  const poolNow = Number(player.experience?.current) || 0;
  const pendingNow = useMemo(
    () => xpProgress(levelNow, poolNow).pending,
    [levelNow, poolNow]
  );
  useEffect(() => {
    if (!ownerReady || pendingNow === 0 || bell.current) return;
    const ring = () => {
      if (bell.current) return;
      // Só conta como tocado se o som tocou de fato: com os eventos desligados
      // ou sem gesto liberado, o sino continua valendo para o próximo clique.
      if (sheetSounds.play('distantBell', 0.25)) bell.current = true;
    };
    document.addEventListener('pointerdown', ring);
    return () => document.removeEventListener('pointerdown', ring);
  }, [ownerReady, pendingNow]);

  const progress = useMemo(() => {
    const p = xpProgress(levelNow, poolNow);
    return {
      level: levelNow,
      earned: p.earned,
      pending: p.pending,
      pool: poolNow,
      into: p.into,
      needed: p.needed,
    };
  }, [levelNow, poolNow]);

  const absorb = useCallback(
    (data: { player?: IPublicPlayer; history?: IEventView[] }) => {
      if (data.player) onPlayer(data.player);
      if (data.history) setHistory(data.history);
    },
    [onPlayer]
  );

  const run = useCallback(
    async <T>(fn: () => Promise<T>): Promise<T | null> => {
      setBusy(true);
      setError('');
      setConflict(false);
      try {
        return await fn();
      } catch (e) {
        if ((e as { status?: number }).status === 409) setConflict(true);
        setError(e instanceof Error ? e.message : 'Não foi possível concluir.');
        return null;
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const close = useCallback(() => {
    planSeq.current += 1;
    setPlanLost(false);
    setView('sheet');
    setPlan(null);
    setKitPlan(null);
    setPickRequest(null);
    setEditingLevel(null);
    setError('');
    setConflict(false);
  }, []);

  const openPick = useCallback((request: TPickRequest) => {
    setNotice('');
    setError('');
    setConflict(false);
    setPickRequest(request);
    setView('pick');
  }, []);

  const openArchetype = useCallback(() => {
    setError('');
    setConflict(false);
    setView('archetype');
    sheetSounds.play('unroll');
  }, []);

  const openGrant = useCallback((prefill?: Partial<IGrantPayload>) => {
    setGrantPrefill(prefill ?? null);
    setError('');
    setView('grant');
  }, []);

  const openRite = useCallback(() => {
    setError('');
    setView('rite');
    sheetSounds.rite();
  }, []);

  const fetchPlan = useCallback(
    async (query: string, fallback: string) => {
      const res = await fetch(api(id, `level?${query}`));
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Not `status`: `run` would read it as a conflict a refresh can solve.
        throw Object.assign(new Error(body?.error ?? fallback), {
          planStatus: res.status,
        });
      }
      return body as ILevelPlan | IKitLevelPlan;
    },
    [id]
  );

  const openPlan = useCallback(
    (data: ILevelPlan | IKitLevelPlan, editing: number | null) => {
      planSeq.current += 1;
      setPlanLost(false);
      setKitPlan(isKitPlan(data) ? data : null);
      setPlan(isKitPlan(data) ? null : data);
      setEditingLevel(editing);
      setConflict(false);
      setView('level');
      sheetSounds.play('unroll');
    },
    []
  );

  const startLevel = useCallback(async () => {
    const data = await run(() =>
      fetchPlan('view=plan', 'Não foi possível abrir a subida.')
    );
    if (data) openPlan(data, null);
  }, [run, fetchPlan, openPlan]);

  const startEdit = useCallback(
    async (level: number) => {
      const data = await run(() =>
        fetchPlan(
          `view=sealed&level=${level}`,
          'Não foi possível abrir o nível.'
        )
      );
      if (data) openPlan(data, level);
    },
    [run, fetchPlan, openPlan]
  );

  const refreshKitPlan = useCallback(
    async (archetype?: string | null) => {
      const seq = ++planSeq.current;
      const data = await run(async () => {
        try {
          return await fetchPlan(
            `${
              editingLevel ? `view=sealed&level=${editingLevel}` : 'view=plan'
            }${archetype ? `&archetype=${encodeURIComponent(archetype)}` : ''}`,
            'Não foi possível atualizar.'
          );
        } catch (e) {
          if (seq !== planSeq.current) return null;
          // The level cannot be taken or edited any more.
          const status = (e as { planStatus?: number }).planStatus;
          if (status === 404 || status === 409) setPlanLost(true);
          throw e;
        }
      });
      if (!data || seq !== planSeq.current) return;
      setPlanLost(false);
      if (isKitPlan(data)) setKitPlan(data);
    },
    [run, fetchPlan, editingLevel]
  );

  const grant = useCallback(
    async (payload: IGrantPayload) => {
      const data = await run(() =>
        send<{ player: IPublicPlayer; history: IEventView[] }>(api(id, 'xp'), {
          amount: payload.amount,
          reason: payload.reason,
          lines: payload.lines,
          reversalOf: payload.reversalOf,
          freeValues: payload.freeValues,
        })
      );
      if (!data) return false;
      absorb(data);
      if (payload.amount < 0) sheetSounds.play('paperSlide');
      else {
        sheetSounds.play('coins');
        sheetSounds.play('coinSeq', 0.35);
      }
      setView('sheet');
      return true;
    },
    [id, run, absorb]
  );

  const roll = useCallback(
    async (
      pool: 'hp' | 'energy' | 'mana' = 'hp',
      archetypeId?: string | null
    ): Promise<IHpRollResult | null> => {
      const data = await run(() =>
        send<IHpRollResult>(api(id, 'level'), {
          action: 'roll',
          pool,
          ...(archetypeId ? { archetypeId } : {}),
          // An edit rolls the die of its own level, never the next one.
          ...(kitPlan && editingLevel ? { level: editingLevel } : {}),
        })
      );
      if (!data) return null;
      // A rolagem já está gravada no banco: o plano passa a carregá-la.
      if (plan) setPlan({ ...plan, hp: { ...plan.hp, roll: { ...data } } });
      setKitPlan((current) => {
        const target = current?.[pool];
        return current && target
          ? { ...current, [pool]: { ...target, roll: { ...data } } }
          : current;
      });
      return data;
    },
    [id, run, plan, kitPlan, editingLevel]
  );

  const seal = useCallback(
    async (choices: ISealChoices | IKitSealChoices, reason?: string) => {
      const level = (kitPlan ?? plan)?.level;
      if (!level) return false;
      const data = await run(() =>
        send<{
          summary: string;
          hpGain: number;
          player: IPublicPlayer;
          history: IEventView[];
        }>(
          api(id, 'level'),
          editingLevel
            ? { action: 'edit', level, choices, reason }
            : { action: 'seal', choices }
        )
      );
      if (!data) return false;
      absorb(data);
      if (editingLevel) {
        sheetSounds.play('stampLight');
        close();
        return true;
      }
      sheetSounds.play('seal');
      const more = xpProgress(
        Number(data.player.level) || level,
        Number(data.player.experience?.current) || 0
      ).pending;
      if (more === 0) sheetSounds.play('fanfare', 0.65);
      else sheetSounds.play('distantBell', 0.5);
      setSealedInfo({
        level,
        got: data.summary.split(', ').filter(Boolean),
        hpGain: data.hpGain,
      });
      setView('sealed');
      return true;
    },
    [id, plan, kitPlan, editingLevel, run, absorb, close]
  );

  const chooseArchetype = useCallback(
    async (body: ILateArchetype) => {
      const data = await run(() =>
        send<{ player: IPublicPlayer; history: IEventView[] }>(
          api(id, 'level'),
          { action: 'archetype', ...body }
        )
      );
      if (!data) return false;
      absorb(data);
      sheetSounds.play('seal');
      return true;
    },
    [id, run, absorb]
  );

  const reopen = useCallback(
    async (level: number, reason: string) => {
      const data = await run(() =>
        send<{ player: IPublicPlayer; history: IEventView[] }>(
          api(id, 'level'),
          {
            action: 'reopen',
            level,
            reason,
          }
        )
      );
      if (!data) return false;
      absorb(data);
      sheetSounds.play('stampLight');
      return true;
    },
    [id, run, absorb]
  );

  const markSeen = useCallback(
    (section: string) => {
      if (!access.isOwner) return;
      const has = (player.novelties ?? []).some((n) => n.section === section);
      if (!has) return;
      void send<{ player: IPublicPlayer }>(api(id, 'level'), {
        action: 'seen',
        section,
      })
        .then((data) => onPlayer(data.player))
        .catch(() => {});
    },
    [access.isOwner, id, onPlayer, player.novelties]
  );

  const answerPicks = useCallback(
    async (answers: IPickAnswers | IKitAnswers): Promise<string | null> => {
      try {
        const data = await send<{ player: IPublicPlayer }>(
          api(id, 'picks'),
          answers
        );
        onPlayer(data.player);
        sheetSounds.play('pick');
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : 'Não foi possível concluir.';
      }
    },
    [id, onPlayer]
  );

  return {
    access,
    accessReady: accessState !== 'wait',
    accessFailed: accessState === 'failed',
    retryAccess,
    history,
    progress,
    view,
    plan,
    kitPlan,
    refreshKitPlan,
    conflict,
    planLost,
    pickRequest,
    openPick,
    openArchetype,
    chooseArchetype,
    sealedInfo,
    busy,
    error,
    editingLevel,
    openGrant,
    grantPrefill,
    openRite,
    startLevel,
    startEdit,
    close,
    grant,
    roll,
    seal,
    reopen,
    markSeen,
    answerPicks,
    absorb,
    clearError: () => {
      setError('');
      setConflict(false);
    },
    notice,
    showNotice: setNotice,
    player,
  };
};
