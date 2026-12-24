import type { Types } from 'mongoose';
import PlayerModel from '../db/players/players';
import CharacterClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type { IAuditActor } from '../db/sheetAudit/sheetAudit.d';
import type {
  IGrantedTalent,
  IGrantPick,
  IPendingGrant,
} from '../lib/grantedTalents';
import type { IFeaturePick, IPlanGrant } from '../lib/levelUp';
import {
  LOCKED_REASON_MIN,
  checkGrantNames,
  derivePendingFeaturePicks,
  type IPendingFeaturePick,
} from '../lib/pendingPicks';
import { normalizeFeaturePick } from '../lib/levelUp';
import {
  buildKnownTalentNames,
  ownedTalentNames,
  talentLockReasons,
  talentNameKeys,
} from '../lib/talentLock';
import { getTalentOptions } from './talent.service';
import { deriveGrantsFor } from './playerSheetLinks.service';
import { rawSheet, recordAudit } from './sheetAudit';

/**
 * Responder, DIRETO NA FICHA, as escolhas que abriram num nível já alcançado e
 * nunca foram respondidas: concessões de talento `oneOf` e características com
 * `choice`. O selo da subida é quem normalmente as responde; aqui ficam as
 * fichas que passaram do nível antes da escolha existir.
 *
 * Duas portas, as duas validando AQUI, no servidor:
 *   - o dono grava na hora (`answerOwnerPicks`), sem opção travada;
 *   - a staff edita pelo rascunho da ficha e `applyStaffPicks` confere o que o
 *     rascunho trouxe, com opção travada permitida e motivo obrigatório.
 */

export class PendingPickError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'PendingPickError';
    this.status = status;
  }
}

type Doc = Record<string, unknown>;
const OBJECT_ID = /^[0-9a-f]{24}$/i;
const isRecord = (v: unknown): v is Doc =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

const REASON_MAX = 300;

// ── As opções de uma concessão, com a trava ──────────────

/**
 * As opções de cada concessão `oneOf`, no formato do plano de subida: nome,
 * descrição, e a trava de pré-requisito com o motivo. Um nome fora do catálogo
 * escolhe-se pelo nome (não há texto para conferir). Com `ignorePrerequisites`
 * nada trava. `level` é o nível da ficha para a trava (na subida, o do selo).
 * É a mesma conta do plano da subida, que a usa daqui.
 */
export async function buildGrantPlans(
  grants: readonly IPendingGrant[],
  ctx: {
    klass: Pick<ICharacterClass, 'name'> & { _id?: unknown };
    level: number;
    talents: { name: string }[];
    granted: readonly IGrantedTalent[];
  }
): Promise<IPlanGrant[]> {
  if (grants.length === 0) return [];
  const catalog = await getTalentOptions(String(ctx.klass._id));
  const byName = new Map<string, (typeof catalog)[number]>();
  for (const o of catalog) {
    for (const k of talentNameKeys(o.name))
      if (!byName.has(k)) byName.set(k, o);
  }
  const known = buildKnownTalentNames(catalog.map((o) => o.name));
  const owned = ownedTalentNames(ctx.talents, ctx.granted);
  return grants.map((g) => {
    const options = (g.options ?? []).map((name) => {
      const [full, ...rest] = talentNameKeys(name);
      const found =
        byName.get(full) ?? rest.map((k) => byName.get(k)).find(Boolean);
      if (!found) {
        return {
          name,
          description: '',
          offCatalog: true,
          ok: true,
          missing: [] as string[],
        };
      }
      // Sem `ignorePrerequisites`, o pré-requisito não cumprido aparece
      // desabilitado com o motivo, nunca some.
      const missing =
        g.ignorePrerequisites === true
          ? []
          : talentLockReasons(found, {
              level: ctx.level,
              className: ctx.klass.name,
              known,
              owned,
            });
      return {
        name: found.name,
        description: found.description ?? '',
        ok: missing.length === 0,
        missing,
      };
    });
    return {
      id: g.id,
      origin: g.grantedBy.label,
      need: g.count,
      ...(g.ignorePrerequisites !== undefined
        ? { ignorePrerequisites: g.ignorePrerequisites }
        : {}),
      ...(g.treatAs ? { treatAs: true } : {}),
      ...(g.note ? { note: g.note } : {}),
      options,
    };
  });
}

// ── O que está pendente numa ficha ───────────────────────

export interface IPendingState {
  player: Doc & { _id: Types.ObjectId; updatedAt?: Date };
  level: number;
  /** As concessões `oneOf` ainda sem resposta (nível alcançado), com o nível. */
  grants: (IPlanGrant & { level: number })[];
  features: IPendingFeaturePick[];
  storedGrantPicks: IGrantPick[];
  storedFeaturePicks: IFeaturePick[];
}

/** A ficha sem classe ligada não tem o que responder: tudo vazio. */
async function loadPending(playerId: string): Promise<IPendingState> {
  if (!OBJECT_ID.test(playerId)) {
    throw new PendingPickError('Ficha não encontrada.', 404);
  }
  const player = await PlayerModel.findById(playerId).lean<
    Doc & { _id: Types.ObjectId; updatedAt?: Date }
  >();
  if (!player) throw new PendingPickError('Ficha não encontrada.', 404);
  const status = player.status as string | undefined;
  if (status && status !== 'approved') {
    throw new PendingPickError('A ficha ainda está em criação.', 409);
  }
  const level = Math.max(1, Math.floor(Number(player.level) || 1));
  const storedGrantPicks = asArray<IGrantPick>(player.grantPicks);
  const storedFeaturePicks = asArray<IFeaturePick>(player.featurePicks);
  const empty = {
    player,
    level,
    grants: [],
    features: [],
    storedGrantPicks,
    storedFeaturePicks,
  };
  if (!player.classId) return empty;
  const klass = await CharacterClassModel.findById(player.classId).lean<
    ICharacterClass & { _id: unknown }
  >();
  // A class 2.0 has its own pendings (services/levelUpKit.service.ts).
  if (!klass || klass.edition === 2) return empty;

  const talents = asArray<{ key: string; level: number; name: string }>(
    player.talents
  );
  const derived = await deriveGrantsFor(
    {
      classId: klass._id,
      level,
      talents,
      archetype: player.archetype,
      featureChoices: player.featureChoices,
      catalogPicks: player.catalogPicks,
      grantPicks: storedGrantPicks,
      raceId: player.raceId,
      raceChoice: player.raceChoice,
    },
    klass
  );
  const open = derived.pending.filter(
    (g) => g.target.kind === 'oneOf' && !g.because && g.options
  );
  // A trava lê o nível ATUAL da ficha: quem escolhe agora já tem o nível que
  // ganhou desde que a concessão abriu.
  const plans = await buildGrantPlans(open, {
    klass,
    level,
    talents,
    granted: derived.granted,
  });
  const levelOf = new Map(open.map((g) => [g.id, g.level]));
  return {
    player,
    level,
    grants: plans.map((p) => ({ ...p, level: levelOf.get(p.id) ?? 1 })),
    features: derivePendingFeaturePicks(
      { level, featurePicks: storedFeaturePicks },
      klass
    ),
    storedGrantPicks,
    storedFeaturePicks,
  };
}

/** O que a tela precisa: as opções com a trava e as características pendentes. */
export async function getPendingPicks(playerId: string) {
  const { grants, features } = await loadPending(playerId);
  return { grants, features };
}

// ── Conferência (uma só, para as duas portas) ────────────

export interface IPickAnswers {
  grants: { grant: string; names: string[] }[];
  features: { feature: string; value: string }[];
}

export interface IChecked {
  grantPicks: IGrantPick[];
  featurePicks: IFeaturePick[];
  /** As escolhas de opção travada (só a staff): exigem motivo. */
  locked: { origin: string; name: string }[];
}

/**
 * Confere as respostas contra o que está pendente AGORA e devolve os registros
 * no formato do selo, com o nível em que a origem foi alcançada. Recusa
 * concessão ou característica que não está pendente (já respondida, de outra
 * classe, inexistente), nome fora das opções, repetido, a mais ou a menos que o
 * `need`, e a opção travada quando `allowLocked` é falso.
 */
export function checkAnswers(
  state: IPendingState,
  answers: IPickAnswers,
  allowLocked: boolean
): IChecked {
  const out: IChecked = { grantPicks: [], featurePicks: [], locked: [] };
  const seenGrants = new Set<string>();
  for (const answer of answers.grants) {
    const plan = state.grants.find((g) => g.id === answer.grant);
    if (!plan || seenGrants.has(answer.grant)) {
      throw new PendingPickError('Esta concessão não está pendente.', 409);
    }
    seenGrants.add(answer.grant);
    const check = checkGrantNames(plan, answer.names, allowLocked);
    if (!check.ok) {
      throw new PendingPickError(
        check.reason === 'count'
          ? `Escolha ${plan.need} em "${plan.origin}".`
          : `"${plan.origin}": escolha inválida, repetida ou travada${
              check.name ? ` ("${check.name}")` : ''
            }.`
      );
    }
    for (const name of answer.names) {
      out.grantPicks.push({ grant: plan.id, name, level: plan.level });
    }
    for (const name of check.locked) {
      out.locked.push({ origin: plan.origin, name });
    }
  }
  const seenFeatures = new Set<string>();
  for (const answer of answers.features) {
    const item = state.features.find((f) => f.feature === answer.feature);
    if (!item || seenFeatures.has(answer.feature)) {
      throw new PendingPickError('Esta característica não está pendente.', 409);
    }
    seenFeatures.add(answer.feature);
    const value = normalizeFeaturePick(item, answer.value);
    if (value === null) {
      throw new PendingPickError(
        `Escolha válida em "${item.name}" (${item.label}).`
      );
    }
    out.featurePicks.push({
      feature: item.feature,
      value,
      level: item.level,
    });
  }
  return out;
}

/** O corpo cru de uma resposta, já com os tipos conferidos. */
export function parseAnswers(body: unknown): IPickAnswers {
  const b = isRecord(body) ? body : {};
  const grants = asArray<unknown>(b.grants)
    .filter(isRecord)
    .map((g) => ({
      grant: typeof g.grant === 'string' ? g.grant : '',
      names: asArray<unknown>(g.names).map((n) =>
        typeof n === 'string' ? n : ''
      ),
    }));
  const features = asArray<unknown>(b.features)
    .filter(isRecord)
    .map((f) => ({
      feature: typeof f.feature === 'string' ? f.feature : '',
      value: typeof f.value === 'string' ? f.value : '',
    }));
  if (grants.length + features.length === 0) {
    throw new PendingPickError('Nenhuma escolha enviada.');
  }
  return { grants, features };
}

// ── Porta do dono: grava na hora ─────────────────────────

/**
 * O dono responde a escolha pendente da própria ficha. Opção travada é
 * recusada. A gravação só casa se a ficha ainda estiver como foi lida (o
 * `updatedAt`): duas respostas simultâneas não duplicam a escolha.
 */
export async function answerOwnerPicks(
  playerId: string,
  answers: IPickAnswers,
  actor: IAuditActor
) {
  const state = await loadPending(playerId);
  const checked = checkAnswers(state, answers, false);
  const before = await rawSheet(playerId);
  const res = await PlayerModel.updateOne(
    {
      _id: state.player._id,
      ...(state.player.updatedAt ? { updatedAt: state.player.updatedAt } : {}),
    },
    {
      $set: {
        ...(checked.grantPicks.length
          ? { grantPicks: [...state.storedGrantPicks, ...checked.grantPicks] }
          : {}),
        ...(checked.featurePicks.length
          ? {
              featurePicks: [
                ...state.storedFeaturePicks,
                ...checked.featurePicks,
              ],
            }
          : {}),
      },
    }
  );
  if (res.matchedCount === 0) {
    throw new PendingPickError(
      'A ficha foi alterada em outro lugar. Tente de novo.',
      409
    );
  }
  await recordAudit(
    playerId,
    before,
    () => rawSheet(playerId),
    actor,
    'pending-pick'
  );
}

// ── Porta da staff: o rascunho da edição ─────────────────

const sameGrant = (a: IGrantPick, b: IGrantPick) =>
  a.grant === b.grant &&
  a.name === b.name &&
  Number(a.level) === Number(b.level);
const sameFeature = (a: IFeaturePick, b: IFeaturePick) =>
  a.feature === b.feature &&
  a.value === b.value &&
  Number(a.level) === Number(b.level);

/**
 * Confere as listas `grantPicks` e `featurePicks` que o rascunho da staff
 * trouxe e devolve o que gravar. O rascunho manda a lista INTEIRA; o que já
 * estava gravado tem de continuar igual (desfazer um selo é pela reabertura do
 * nível, não por aqui) e o que foi acrescentado é conferido como resposta
 * pendente. Opção travada passa para a staff, mas só com motivo: cada registro
 * novo de opção travada traz `reason` (campo transitório, que NÃO é gravado na
 * ficha e vai para a auditoria). Devolve `null` se o rascunho não tocou nas
 * listas.
 */
export function checkStaffPicksAgainst(
  state: IPendingState,
  incoming: { grantPicks?: unknown; featurePicks?: unknown }
): null | {
  grantPicks?: IGrantPick[];
  featurePicks?: IFeaturePick[];
  /** O motivo da auditoria (um por opção travada). */
  reason?: string;
} {
  const touchesGrants = 'grantPicks' in incoming;
  const touchesFeatures = 'featurePicks' in incoming;
  if (!touchesGrants && !touchesFeatures) return null;

  const rawGrants = asArray<unknown>(incoming.grantPicks).filter(isRecord);
  const rawFeatures = asArray<unknown>(incoming.featurePicks).filter(isRecord);
  const grantsIn = rawGrants.map((p) => ({
    grant: String(p.grant ?? ''),
    name: String(p.name ?? ''),
    level: Number(p.level),
    reason: typeof p.reason === 'string' ? p.reason.trim() : '',
  }));
  const featuresIn = rawFeatures.map((p) => ({
    feature: String(p.feature ?? ''),
    value: String(p.value ?? ''),
    level: Number(p.level),
  }));

  const keptGrants = touchesGrants
    ? state.storedGrantPicks.every((s) => grantsIn.some((p) => sameGrant(p, s)))
    : true;
  const keptFeatures = touchesFeatures
    ? state.storedFeaturePicks.every((s) =>
        featuresIn.some((p) => sameFeature(p, s))
      )
    : true;
  if (!keptGrants || !keptFeatures) {
    throw new PendingPickError(
      'Escolhas já gravadas só mudam pela reabertura do nível.',
      409
    );
  }

  const addedGrants = grantsIn.filter(
    (p) => !state.storedGrantPicks.some((s) => sameGrant(p, s))
  );
  const addedFeatures = featuresIn.filter(
    (p) => !state.storedFeaturePicks.some((s) => sameFeature(p, s))
  );
  const byGrant = new Map<string, string[]>();
  for (const p of addedGrants) {
    byGrant.set(p.grant, [...(byGrant.get(p.grant) ?? []), p.name]);
  }
  const checked = checkAnswers(
    state,
    {
      grants: [...byGrant].map(([grant, names]) => ({ grant, names })),
      features: addedFeatures.map((f) => ({
        feature: f.feature,
        value: f.value,
      })),
    },
    true
  );

  // Motivo obrigatório para cada opção travada nova.
  const reasons: string[] = [];
  for (const lock of checked.locked) {
    const given = addedGrants.find(
      (p) => p.name === lock.name && p.reason.length >= LOCKED_REASON_MIN
    );
    if (!given) {
      throw new PendingPickError(
        `Escreva o motivo de escolher "${lock.name}" (pré-requisito não cumprido).`
      );
    }
    reasons.push(
      `${lock.origin}: ${lock.name} (pré-requisito não cumprido): ${given.reason.slice(0, REASON_MAX)}`
    );
  }

  return {
    ...(touchesGrants
      ? { grantPicks: [...state.storedGrantPicks, ...checked.grantPicks] }
      : {}),
    ...(touchesFeatures
      ? { featurePicks: [...state.storedFeaturePicks, ...checked.featurePicks] }
      : {}),
    ...(reasons.length ? { reason: reasons.join(' · ').slice(0, 1000) } : {}),
  };
}

/** Lê o que está pendente agora e confere o rascunho da staff contra isso. */
export async function checkStaffPicks(
  playerId: string,
  incoming: { grantPicks?: unknown; featurePicks?: unknown }
) {
  if (!('grantPicks' in incoming) && !('featurePicks' in incoming)) {
    return null;
  }
  return checkStaffPicksAgainst(await loadPending(playerId), incoming);
}

/** Grava o que `checkStaffPicks` aprovou. */
export async function writeStaffPicks(
  playerId: string,
  checked: { grantPicks?: IGrantPick[]; featurePicks?: IFeaturePick[] }
) {
  const $set: Doc = {};
  if (checked.grantPicks) $set.grantPicks = checked.grantPicks;
  if (checked.featurePicks) $set.featurePicks = checked.featurePicks;
  if (Object.keys($set).length === 0) return;
  await PlayerModel.updateOne({ _id: playerId }, { $set });
}
