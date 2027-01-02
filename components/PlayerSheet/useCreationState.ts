'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import type { ICreationKit } from '@/db/players/player.d';
import type { IDraftBody } from '@/services/creation.service';
import { sheetSounds } from '@/lib/sheetSounds';
import type {
  AttributeRoll,
  CreationPayload,
  CreationView,
  ICreation,
  WizardStep,
} from './CreationContext';

/**
 * O estado da criação. Fica no organismo da ficha (e não em cada passo) porque
 * o rascunho atravessa o assistente, a revisão e a faixa de estado da ficha.
 *
 * O rascunho vive no SERVIDOR: cada passo vira um PATCH, e a resposta (a ficha
 * refeita com os derivados) é o que a tela passa a mostrar. Entre a digitação e
 * a resposta o que o usuário mudou aparece na hora (`pending`), sem esperar.
 */

const api = (playerId: string, path = '') =>
  `/api/embed/players/${playerId}/${path}`;

const MSG_SOURCE = 'ifdb-embed';

class ApiError extends Error {
  issues?: unknown;
}

// A request that never answers would hold the save queue forever.
const REQUEST_TIMEOUT = 60000;

async function call<T>(
  url: string,
  method: 'GET' | 'POST' | 'PATCH',
  body?: unknown
) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }).catch(() => {
    // The browser's own message is in English.
    throw new Error('O servidor não respondeu.');
  });
  const data = await res.json().catch(() => {
    // A body cut short (timeout, dropped connection) is not a success.
    if (res.ok) throw new Error('O servidor não respondeu.');
    return {};
  });
  if (!res.ok) {
    const error = new ApiError(data?.error ?? 'Não foi possível concluir.');
    error.issues = data?.issues;
    throw Object.assign(error, { status: res.status });
  }
  return data as T;
}

/** The server merges `creation.kit` key by key, and the equipment per item. */
const mergeKit = (
  a: ICreationKit | undefined,
  b: ICreationKit | undefined
): ICreationKit | undefined => {
  if (!a || !b) return b ?? a;
  return {
    ...a,
    ...b,
    ...(a.equipment || b.equipment
      ? { equipment: { ...a.equipment, ...b.equipment } }
      : {}),
    ...(a.extraChoices || b.extraChoices
      ? { extraChoices: { ...a.extraChoices, ...b.extraChoices } }
      : {}),
  };
};

/** Aplica um corpo de rascunho sobre o que a tela já mostra (otimista). */
function applyBody(data: CreationPayload, body: IDraftBody): CreationPayload {
  const player = { ...(data.player ?? {}) } as Record<string, unknown>;
  const creation = { ...data.creation } as Record<string, unknown>;
  for (const [key, value] of Object.entries(body.fields ?? {})) {
    // Stored in another shape than the one written: wait for the server.
    if (key === 'originCity' || key === 'crossEvolution') continue;
    if (key === 'equipment') {
      player.equipment = {
        ...((player.equipment as object) ?? {}),
        ...(value as object),
      };
    } else if (key === 'playerSpellcasting') {
      player.playerSpellcasting = {
        ...((player.playerSpellcasting as object) ?? {}),
        ...(value as object),
      };
    } else {
      player[key] = value;
    }
  }
  const kit = mergeKit(creation.kit as ICreationKit, body.creation?.kit);
  Object.assign(creation, body.creation ?? {});
  if (kit) creation.kit = kit;
  // The delivered record is the server's: only the cart is written here.
  if (body.creation?.shop) {
    creation.shop = { ...data.creation.shop, ...body.creation.shop };
  }
  if (body.skills) creation.classSkills = body.skills;
  if (body.staffSkills) {
    creation.staffSkills = body.staffSkills as typeof creation.staffSkills;
  }
  if (body.grants) {
    creation.grants = {
      ...((creation.grants as object) ?? {}),
      ...body.grants,
    };
  }
  return {
    ...data,
    player: player as unknown as IPublicPlayer,
    creation: creation as CreationPayload['creation'],
  };
}

const mergeBodies = (a: IDraftBody, b: IDraftBody): IDraftBody => {
  const { kit: waiting, shop: cart, ...creation } = a.creation ?? {};
  // Picks of the previous class would have the whole body refused.
  const newClass = !!b.fields && 'classId' in b.fields;
  const kit = newClass ? undefined : waiting;
  return {
    fields: { ...a.fields, ...b.fields },
    creation: {
      ...creation,
      ...(cart && !newClass ? { shop: cart } : {}),
      ...b.creation,
      ...(kit || b.creation?.kit
        ? { kit: mergeKit(kit, b.creation?.kit) }
        : {}),
    },
    ...((b.skills ?? a.skills) ? { skills: b.skills ?? a.skills } : {}),
    ...(a.grants || b.grants ? { grants: { ...a.grants, ...b.grants } } : {}),
    ...((b.staffSkills ?? a.staffSkills)
      ? { staffSkills: b.staffSkills ?? a.staffSkills }
      : {}),
  };
};

// ── Cópia local do que ainda não chegou ao servidor ──────────
//
// O servidor é a fonte da verdade, mas uma falha de rede, o Render acordando
// ou um F5 no meio do envio não podem levar o que a pessoa digitou. O que está
// pendente fica também no navegador e é reenviado ao voltar.

const backupKey = (id: string) => `ifdb-creation-backup:${id}`;

function readBackup(id: string): IDraftBody | null {
  try {
    const raw = window.localStorage.getItem(backupKey(id));
    return raw ? (JSON.parse(raw) as IDraftBody) : null;
  } catch {
    return null;
  }
}

function writeBackup(id: string, body: IDraftBody | null) {
  try {
    if (body) window.localStorage.setItem(backupKey(id), JSON.stringify(body));
    else window.localStorage.removeItem(backupKey(id));
  } catch {
    // Sem armazenamento (aba anônima, bloqueio): segue só com o servidor.
  }
}

/**
 * O servidor RECUSOU o conteúdo (valor inválido, estado que não aceita mais
 * escrita): aí a tela volta ao que vale. Qualquer outra falha — rede, 5xx,
 * sessão ou origem — é passageira: o que foi digitado fica e é reenviado.
 */
const isRejection = (error: unknown) => {
  const status = (error as { status?: number })?.status;
  return status === 400 || status === 409 || status === 422;
};

const NONE_LINKS = { race: false, choice: false, klass: false };

/** Which choices in a body make the server recompute the sheet. */
const linksOf = (body: IDraftBody | null): typeof NONE_LINKS => {
  const fields = body?.fields ?? {};
  return {
    race: 'raceId' in fields,
    choice: 'raceChoice' in fields || 'crossEvolution' in fields,
    klass: 'classId' in fields,
  };
};

// How long to wait for the forum to say who is looking before treating it as
// a visitor: short when there is no handshake under way.
const IDENTIFY_WAIT = 8000;
const VISITOR_WAIT = 300;

const RETRY_DELAYS = [2000, 5000, 10000, 20000, 30000];

export const useCreationState = (args: {
  player: IPublicPlayer;
  identified: boolean;
  /** The forum handshake has not finished. */
  identifying: boolean;
  access: { isStaff: boolean; isOwner: boolean };
  accessReady: boolean;
  accessFailed: boolean;
  retryAccess: () => void;
  forumOrigin: string;
}): ICreation => {
  const {
    player: sheet,
    identified,
    identifying,
    access,
    accessReady,
    accessFailed,
    retryAccess,
    forumOrigin,
  } = args;
  const id = String(sheet._id);
  const sheetStatus = sheet.status;
  const inCreation = !!sheetStatus && sheetStatus !== 'approved';

  const [data, setData] = useState<CreationPayload | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [waited, setWaited] = useState(false);
  const [draftFailed, setDraftFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [recalculating, setRecalculating] = useState(NONE_LINKS);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [view, setView] = useState<CreationView>('sheet');
  const [step, setStep] = useState<WizardStep>('identidade');
  const [adjusting, setAdjusting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Há alterações que o servidor ainda não confirmou (falha passageira).
  const [unsaved, setUnsaved] = useState(false);

  const pending = useRef<IDraftBody | null>(null);
  // The request being answered: saves and re-reads go one at a time.
  const inFlight = useRef<Promise<boolean> | null>(null);
  const timer = useRef(0);
  const retries = useRef(0);
  // Counts race changes and picks, so a late answer does not undo a newer one.
  const raceCount = useRef(0);
  const raceVersion = useCallback(() => raceCount.current, []);
  const claimRace = useCallback(() => ++raceCount.current, []);

  // Sem identificação (nem sessão) o rascunho nunca carrega: é visitante.
  useEffect(() => {
    if (!inCreation || identified) return;
    const t = window.setTimeout(
      () => setWaited(true),
      identifying ? IDENTIFY_WAIT : VISITOR_WAIT
    );
    return () => window.clearTimeout(t);
  }, [inCreation, identified, identifying]);

  /** Sends what is waiting. False when the server did not take it. */
  const send = useCallback(async () => {
    const body = pending.current;
    if (!body) return true;
    pending.current = null;
    setSaving(true);
    let retryIn = 0;
    try {
      const next = await call<CreationPayload>(api(id, 'draft'), 'PATCH', body);
      // O que foi digitado enquanto a resposta voltava continua na tela.
      setData(pending.current ? applyBody(next, pending.current) : next);
      writeBackup(id, pending.current);
      retries.current = 0;
      setRecalculating(linksOf(pending.current));
      setUnsaved(false);
      setRefreshFailed(false);
      setError('');
      return true;
    } catch (e) {
      const message =
        e instanceof Error ? e.message : 'Não foi possível salvar.';
      if (isRejection(e)) {
        // O servidor não aceitou ESTE conteúdo: a tela volta ao que vale.
        setError(message);
        writeBackup(id, pending.current);
        setUnsaved(false);
        try {
          const fresh = await call<CreationPayload>(api(id, 'draft'), 'GET');
          setData(pending.current ? applyBody(fresh, pending.current) : fresh);
        } catch {
          // Sem rede: fica o que está, e a pessoa pode pedir de novo.
          setRefreshFailed(true);
        }
        setRecalculating(linksOf(pending.current));
      } else {
        // Passageira: nada se perde. O corpo volta para a fila (com o que foi
        // digitado depois por cima) e sai de novo, cada vez mais espaçado.
        pending.current = pending.current
          ? mergeBodies(body, pending.current)
          : body;
        writeBackup(id, pending.current);
        setUnsaved(true);
        setError(`Não salvo: ${message} Tentando de novo…`);
        retryIn =
          RETRY_DELAYS[Math.min(retries.current, RETRY_DELAYS.length - 1)];
        retries.current += 1;
      }
      return false;
    } finally {
      setSaving(!!pending.current && retryIn === 0);
      // O que chegou durante a resposta sai logo em seguida; depois de uma
      // falha passageira, só depois da espera.
      if (pending.current) {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(
          () => void flushRef.current(),
          retryIn
        );
      }
    }
  }, [id]);

  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(timer.current);
    if (inFlight.current) return inFlight.current;
    if (!pending.current) return Promise.resolve(true);
    const run = send().finally(() => {
      inFlight.current = null;
    });
    inFlight.current = run;
    return run;
  }, [send]);

  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });

  // O rascunho só carrega para quem pode vê-lo (o servidor decide).
  useEffect(() => {
    // Só quem pode editar (dona ou admin) lê o rascunho, e só até a aprovação.
    if (!identified || !inCreation || !(access.isOwner || access.isStaff)) {
      return;
    }
    let alive = true;
    call<CreationPayload>(api(id, 'draft'), 'GET')
      .then((next) => {
        if (!alive) return;
        // Volta com o que não tinha chegado ao servidor (F5, aba fechada, rede
        // caída): reaplica na tela e reenvia.
        const backup = readBackup(id);
        if (backup) {
          pending.current = pending.current
            ? mergeBodies(backup, pending.current)
            : backup;
          setData(applyBody(next, pending.current));
          setRecalculating(linksOf(pending.current));
          setSaving(true);
          timer.current = window.setTimeout(() => void flushRef.current(), 0);
        } else {
          setData(next);
        }
        setForbidden(false);
        setDraftFailed(false);
      })
      .catch((e) => {
        if (!alive) return;
        const code = (e as { status?: number })?.status;
        // Only a refusal makes a visitor; anything else can be tried again.
        if (code === 401 || code === 403) setForbidden(true);
        else setDraftFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [
    id,
    identified,
    inCreation,
    access.isOwner,
    access.isStaff,
    sheetStatus,
    attempt,
  ]);

  const patch = useCallback(
    (body: IDraftBody) => {
      const fields = body.fields ?? {};
      if ('raceId' in fields || 'raceChoice' in fields) claimRace();
      setData((prev) => (prev ? applyBody(prev, body) : prev));
      pending.current = pending.current
        ? mergeBodies(pending.current, body)
        : body;
      writeBackup(id, pending.current);
      setSaving(true);
      const links = linksOf(body);
      setRecalculating((prev) => ({
        race: prev.race || links.race,
        choice: prev.choice || links.choice,
        klass: prev.klass || links.klass,
      }));
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), 450);
    },
    [claimRace, flush, id]
  );

  // Sair da tela com o que está esperando: grava antes.
  useEffect(() => {
    const onHide = () => {
      if (!pending.current) return;
      void fetch(api(id, 'draft'), {
        method: 'PATCH',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pending.current),
      });
      // A fila e a cópia local ficam: se a página voltar do cache do navegador,
      // ou este envio não chegar, sai de novo (repetir o valor é inofensivo).
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [id]);

  /** Sends everything waiting, including what is already on its way. */
  const drain = useCallback(async () => {
    if (!(await flush())) return false;
    return pending.current ? flush() : true;
  }, [flush]);

  const guarded = useCallback(
    async <T>(
      fn: () => Promise<T>,
      /** The page reloads after success: stay busy until it does. */
      leaves = false
    ): Promise<T | null> => {
      setBusy(true);
      setError('');
      try {
        // As escolhas em espera valem antes de uma rolagem ou do envio. Se não
        // chegaram ao servidor, o erro já está na tela e nada mais é feito.
        if (!(await drain())) {
          setBusy(false);
          return null;
        }
        const result = await fn();
        if (!leaves) setBusy(false);
        return result;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Não foi possível concluir.');
        setBusy(false);
        return null;
      }
    },
    [drain]
  );

  /** Reads the draft again, in the same queue as the saves. */
  const reload = useCallback(async () => {
    while (inFlight.current) await inFlight.current;
    const read = call<CreationPayload>(api(id, 'draft'), 'GET').then(
      (fresh) => {
        setData(pending.current ? applyBody(fresh, pending.current) : fresh);
        setRefreshFailed(false);
      }
    );
    inFlight.current = read
      .then(
        () => true,
        () => false
      )
      .finally(() => {
        inFlight.current = null;
        if (pending.current) {
          timer.current = window.setTimeout(() => void flushRef.current(), 0);
        }
      });
    await read;
  }, [id]);

  const retrySync = useCallback(async () => {
    setError('');
    if (pending.current) {
      await flush();
      return;
    }
    try {
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível atualizar.');
    }
  }, [flush, reload]);

  const tellForum = useCallback(() => {
    // A mesma ficha pode estar aberta no post e no modal ampliado.
    if (window.parent !== window && forumOrigin) {
      window.parent.postMessage(
        { source: MSG_SOURCE, type: 'sheet:saved', id },
        forumOrigin
      );
    }
  }, [forumOrigin, id]);

  const roll = useCallback(
    (path: 'roll-attributes' | 'roll-gil') =>
      guarded(async () => {
        const result = await call<AttributeRoll>(
          api(id, `draft/${path}`),
          'POST'
        );
        // The roll is recorded: a failed re-read must not look like it failed.
        await reload().catch(() => {
          setRefreshFailed(true);
          setError('A rolagem foi gravada, mas a ficha não atualizou.');
        });
        return result;
      }),
    [guarded, id, reload]
  );

  /** A write on the origin routes, which answer with the whole draft. */
  const originCall = useCallback(
    async (path: string, body?: unknown) => {
      try {
        const result = await call<CreationPayload>(api(id, path), 'POST', body);
        await reload().catch(() => {
          setRefreshFailed(true);
          setError('A resposta foi gravada, mas a ficha não atualizou.');
        });
        return result;
      } catch (e) {
        const code = (e as { status?: number })?.status;
        // Show what the server holds: it was already answered or rolled.
        if (code === 409) await reload().catch(() => setRefreshFailed(true));
        throw e;
      }
    },
    [id, reload]
  );

  const rollOrigin = useCallback(
    () =>
      guarded(async () => {
        try {
          return await originCall('draft/roll-origin');
        } catch (e) {
          const code = (e as { status?: number })?.status;
          if (code && (code < 500 || code === 503)) throw e;
          throw new Error(
            'A resposta do servidor não chegou. Tente de novo: se o dado já caiu, você recebe o mesmo resultado.'
          );
        }
      }),
    [guarded, originCall]
  );

  const chooseOrigin = useCallback(
    async (slug: string) =>
      !!(await guarded(() => originCall('draft/choose-origin', { slug }))),
    [guarded, originCall]
  );

  const answerEvolution = useCallback(
    async (accept: boolean) =>
      !!(await guarded(() => originCall('draft/evolution', { accept }))),
    [guarded, originCall]
  );

  // Enviar, aprovar e devolver mudam o que TODOS veem: a ficha recarrega.
  const transition = useCallback(
    (path: string, body: unknown, sound: () => void) =>
      guarded(async () => {
        try {
          await call(api(id, path), 'POST', body);
          sound();
        } catch (e) {
          // A 409 here means the sheet already moved on (often an earlier
          // attempt that did go through): show what it is now.
          const conflict = (e as { status?: number })?.status === 409;
          // 422 may mean the shop was recalculated: show the new balance.
          if ((e as { status?: number })?.status === 422) {
            await reload().catch(() => setRefreshFailed(true));
          }
          if (path === 'submit' || !conflict) throw e;
        }
        tellForum();
        window.location.reload();
        return true;
      }, true),
    [guarded, id, reload, tellForum]
  );

  const canEdit =
    inCreation && (access.isOwner || access.isStaff) && !forbidden;

  const status = data?.status ?? sheetStatus;

  const mayRead = access.isOwner || access.isStaff;
  const failed = !data && (draftFailed || accessFailed);
  const loading =
    inCreation &&
    !data &&
    !forbidden &&
    !failed &&
    (identified ? !accessReady || mayRead : !waited);
  const loaded = !loading;
  const retryLoad = useCallback(() => {
    if (accessFailed) retryAccess();
    setDraftFailed(false);
    setAttempt((n) => n + 1);
  }, [accessFailed, retryAccess]);

  return useMemo<ICreation>(
    () => ({
      status,
      isOwner: access.isOwner,
      isStaff: access.isStaff,
      canEdit,
      forbidden,
      loaded,
      identifying: !identified,
      failed,
      retryLoad,
      recalculating,
      canRetry: unsaved || refreshFailed,
      retrySync,
      data,
      player: data?.player ?? null,
      view,
      step,
      setStep,
      openRite: () => {
        sheetSounds.rite();
        setView('rite');
      },
      openWizard: (to) => {
        if (to) setStep(to);
        sheetSounds.play('unroll');
        setView('wizard');
      },
      openReview: () => setView('review'),
      adjusting,
      startAdjust: () => {
        setAdjusting(true);
        setView('sheet');
      },
      cancelAdjust: () => {
        setAdjusting(false);
        setView('review');
      },
      close: () => {
        void flush();
        setView('sheet');
      },
      patch,
      raceVersion,
      claimRace,
      saving,
      unsaved,
      error,
      clearError: () => setError(''),
      rollAttributes: () => roll('roll-attributes'),
      rollGil: () => roll('roll-gil'),
      rollOrigin,
      chooseOrigin,
      answerEvolution,
      submit: async () =>
        !!(await transition('submit', {}, () => {
          sheetSounds.play('seal');
          sheetSounds.play('distantBell', 0.5);
        })),
      approve: async () =>
        !!(await transition('approve', {}, () => {
          sheetSounds.play('seal');
          sheetSounds.play('fanfare', 0.4);
        })),
      returnSheet: async (notes, steps) =>
        !!(await transition('return', { notes, steps }, () =>
          sheetSounds.play('crumple')
        )),
      busy,
    }),
    [
      status,
      access.isOwner,
      access.isStaff,
      canEdit,
      forbidden,
      loaded,
      identified,
      failed,
      retryLoad,
      recalculating,
      refreshFailed,
      retrySync,
      data,
      view,
      step,
      adjusting,
      patch,
      raceVersion,
      claimRace,
      saving,
      unsaved,
      error,
      roll,
      rollOrigin,
      chooseOrigin,
      answerEvolution,
      transition,
      busy,
      flush,
    ]
  );
};
