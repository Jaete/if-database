import { normalizeStaffSkills } from '../lib/skills';
import { pickWritablePlayerFields } from '../db/players/publicFields';
import type { IAuditActor } from '../db/sheetAudit/sheetAudit.d';
import { getPlayerById, updatePlayerById } from './player.service';
import { PlayerSheetError } from './playerSheetLinks.service';
import { rawSheet, recordAudit } from './sheetAudit';
import {
  PendingPickError,
  checkStaffPicks,
  writeStaffPicks,
} from './pendingPicks.service';
import { applyKitConPools } from './kitConPools';
import { planSheetSpeed } from './sheetSpeed.service';
import { planStaffOrigin } from './crossEvolution.service';
import CharacterClassModel from '../db/classes/classes';
import PlayerModel from '../db/players/players';
import type { IClassKit } from '../db/classes/classKit.d';
import type { IClassPicks } from '../db/players/player.d';
import { KitRuleError } from '../lib/levelUpKit';
import { staffClassPicks } from './levelUpKit.service';
import { lostSpells, staffOutsideSpells } from './kitSpells.service';
import { normalizeStats } from '../lib/staffStats';
import { attributeKeyOf, modifierOf, spellSaveDC } from '../lib/stats';

/**
 * Normalizações da edição da ficha pela staff, compartilhadas pela edição livre
 * (PUT do embed) e pela aprovação com ajustes.
 */

/**
 * O CD de resistência é 8 + modificador do atributo de conjuração + bônus de
 * proficiência. Recalcular aqui mantém o número gravado coerente mesmo quando
 * o que mudou foi o atributo ou a proficiência, e não a tela de magias.
 *
 * `stored` é a ficha como está hoje: o cliente manda só as subárvores que
 * tocou, então cada parcela da conta pode vir do corpo ou do documento.
 */
export function normalizeSpellDC(
  data: Record<string, unknown>,
  stored: Record<string, unknown> | null
) {
  const casting = (data.playerSpellcasting ?? stored?.playerSpellcasting) as
    | Record<string, unknown>
    | undefined;
  if (!casting || typeof casting !== 'object') return;

  const key = attributeKeyOf(String(casting.ability ?? ''));
  if (!key) return;

  const playerStats = (data.playerStats ?? stored?.playerStats) as
    | Record<string, { modifier?: number } | undefined>
    | undefined;
  const flat = (data.stats ?? stored?.stats) as
    | Record<string, number | undefined>
    | undefined;

  const modifier =
    typeof playerStats?.[key]?.modifier === 'number'
      ? (playerStats[key] as { modifier: number }).modifier
      : typeof flat?.[key] === 'number'
        ? modifierOf(flat[key])
        : undefined;
  if (modifier === undefined) return;

  const proficiency =
    Number(data.proficiencyBonus ?? stored?.proficiencyBonus) || 0;

  // Quando a conjuração não veio no corpo, ela entra agora: o CD mudou por
  // causa de outro campo e precisa ser gravado junto com ele.
  data.playerSpellcasting = {
    ...casting,
    saveDC: spellSaveDC(modifier, proficiency),
  };
}

/**
 * As perícias que a staff mandou: sem restrição de fonte (ela pode dar a
 * especialização direto ou tirar a proficiência da classe). O único teto é o
 * nível 2, o mais alto que existe; `proficient` acompanha as fontes.
 */
export function normalizeSkills(data: Record<string, unknown>) {
  const prof = data.proficiencies;
  if (!prof || typeof prof !== 'object') return;
  const skills = (prof as Record<string, unknown>).skills;
  if (!Array.isArray(skills)) return;
  (prof as Record<string, unknown>).skills = normalizeStaffSkills(
    skills.filter((s) => s && typeof s === 'object')
  );
}

/**
 * The `faith` of a staff draft: whole numbers of 0 or more; an emptied field
 * goes back to the rule.
 */
export function normalizeFaith(data: Record<string, unknown>) {
  const sent = data.faith;
  if (sent === undefined || sent === null) return;
  if (typeof sent !== 'object' || Array.isArray(sent)) {
    throw new SheetEditError('Fé inválida.');
  }
  data.faith = Object.fromEntries(
    (['current', 'max', 'dc'] as const).flatMap((key) => {
      const value = (sent as Record<string, unknown>)[key];
      if (value === undefined || value === null || value === '') return [];
      const number = Number(value);
      if (!Number.isInteger(number) || number < 0 || number > 999) {
        throw new SheetEditError(
          'A Fé aceita apenas números inteiros, de 0 a 999.'
        );
      }
      return [[key, number]];
    })
  );
}

/** Same contract as `normalizeFaith`, for the Temporal Fragments. */
export function normalizeFragments(data: Record<string, unknown>) {
  const sent = data.fragments;
  if (sent === undefined || sent === null) return;
  if (typeof sent !== 'object' || Array.isArray(sent)) {
    throw new SheetEditError('Fragmentos Temporais inválidos.');
  }
  data.fragments = Object.fromEntries(
    (['current', 'max'] as const).flatMap((key) => {
      const value = (sent as Record<string, unknown>)[key];
      if (value === undefined || value === null || value === '') return [];
      const number = Number(value);
      if (!Number.isInteger(number) || number < 0 || number > 999) {
        throw new SheetEditError(
          'Os Fragmentos Temporais aceitam apenas números inteiros, de 0 a 999.'
        );
      }
      return [[key, number]];
    })
  );
}

export class SheetEditError extends Error {
  status: number;
  /** Spell ids the save would remove: the staff sends them back to confirm. */
  removal?: string[];
  constructor(message: string, status = 400, removal?: string[]) {
    super(message);
    if (removal) this.removal = removal;
    this.name = 'SheetEditError';
    this.status = status;
  }
}

/**
 * The read this editor works on drops the Mana and the spells of an archetype
 * it may not show (`stripHiddenArchetype`): a draft made on that blank would
 * overwrite what is stored, so it is refused.
 */
export function assertHiddenPoolsUntouched(
  read: unknown,
  stored: Record<string, unknown> | null,
  data: Record<string, unknown>
) {
  const slugOf = (sheet: unknown) =>
    (sheet as { archetype?: { slug?: string } | null } | null)?.archetype?.slug;
  if (!slugOf(stored) || slugOf(read)) return;
  if ('mana' in data || 'playerSpellcasting' in data) {
    throw new SheetEditError(
      'O arquétipo desta ficha está reservado: a Mana e as magias não aparecem aqui e não podem ser salvas. Desfaça essas alterações. Para trocar o arquétipo, salve a troca antes.',
      409
    );
  }
}

/** What to store for the `classPicks` of a staff draft (class 2.0). */
async function planStaffClassPicks(
  before: Record<string, unknown>,
  data: Record<string, unknown>,
  raw: unknown
): Promise<{ classPicks?: IClassPicks | null }> {
  const classId = String(before.classId ?? '');
  if ('classId' in data && String(data.classId ?? '') !== classId) {
    throw new SheetEditError('Salve a troca de classe antes das escolhas.');
  }
  const klass = /^[0-9a-f]{24}$/i.test(classId)
    ? await CharacterClassModel.findById(classId)
        .select('edition kit')
        .lean<{ edition?: number; kit?: IClassKit }>()
    : null;
  if (klass?.edition !== 2 || !klass.kit) {
    throw new SheetEditError('A classe da ficha não tem escolhas deste tipo.');
  }
  try {
    return {
      classPicks: staffClassPicks(
        klass.kit,
        raw,
        before.classPicks as IClassPicks | undefined
      ),
    };
  } catch (error) {
    if (error instanceof KitRuleError) throw new SheetEditError(error.message);
    throw error;
  }
}

async function dropReconvertedSpells(
  before: Record<string, unknown>,
  data: Record<string, unknown>,
  classPicks: unknown,
  confirmed: unknown
) {
  const casting = (data.playerSpellcasting ?? before.playerSpellcasting) as
    | { spellRefs?: { spellId: unknown }[] }
    | undefined;
  const refs = casting?.spellRefs ?? [];
  // A spell added in this same draft was judged as an addition.
  const had = new Set(
    (before.playerSpellcasting as typeof casting | undefined)?.spellRefs?.map(
      (r) => String(r.spellId)
    )
  );
  const lost = await lostSpells(
    String(before.classId ?? ''),
    before,
    {
      level: before.level,
      archetype: ('archetype' in data ? data.archetype : before.archetype) as {
        slug?: string;
      } | null,
      classPicks,
    },
    refs.map((r) => String(r.spellId)).filter((id) => had.has(id))
  );
  if (!lost.length) return;
  const seen = new Set(Array.isArray(confirmed) ? confirmed.map(String) : []);
  if (lost.some((s) => !seen.has(s.id))) {
    throw new SheetEditError(
      `Salvar remove da ficha as magias que vinham só da Ordem ou dos Domínios perdidos: ${lost.map((s) => s.name).join(', ')}.`,
      409,
      lost.map((s) => s.id)
    );
  }
  const gone = new Set(lost.map((s) => s.id));
  data.playerSpellcasting = {
    ...casting,
    spellRefs: refs.filter((r) => !gone.has(String(r.spellId))),
  };
}

/**
 * A edição livre da ficha pela staff (o PUT do embed): grava os campos
 * graváveis, confere raça, classe, magias e talentos, e audita o antes → depois.
 * A permissão (staff, nunca a dona) é conferida por quem chama.
 */
export async function staffEditSheet(
  id: string,
  body: {
    fields?: unknown;
    updatedAt?: unknown;
    confirmSpellRemoval?: unknown;
  },
  actor: IAuditActor
) {
  const data = pickWritablePlayerFields(body?.fields);
  // As escolhas pendentes (`grantPicks`/`featurePicks`) não são campo gravável
  // comum: o servidor as confere à parte, como resposta a uma escolha pendente.
  const fields =
    body?.fields && typeof body.fields === 'object'
      ? (body.fields as Record<string, unknown>)
      : {};
  const picksIn: { grantPicks?: unknown; featurePicks?: unknown } = {
    ...('grantPicks' in fields ? { grantPicks: fields.grantPicks } : {}),
    ...('featurePicks' in fields ? { featurePicks: fields.featurePicks } : {}),
  };
  // `staffSpeed` lives in `creation`, so it is not a writable field either.
  const hasSpeed = 'staffSpeed' in fields;
  // `originCity` and `crossEvolution` are not writable fields either.
  const hasOrigin = 'originCity' in fields || 'crossEvolution' in fields;
  normalizeSkills(data);
  normalizeFaith(data);
  normalizeFragments(data);
  // Class 2.0 picks: not a writable field either.
  const hasClassPicks = 'classPicks' in fields;
  if (
    Object.keys(data).length === 0 &&
    Object.keys(picksIn).length === 0 &&
    !hasSpeed &&
    !hasOrigin &&
    !hasClassPicks
  ) {
    throw new SheetEditError('Nada para salvar', 400);
  }
  const current = await getPlayerById(id);
  if (!current) throw new SheetEditError('Ficha não encontrada', 404);

  // Em criação a edição livre não existe (o assistente e a revisão a
  // substituem); ela é para ficha aprovada ou antiga.
  if (current.status && current.status !== 'approved') {
    throw new SheetEditError(
      'A ficha ainda está em criação: use o assistente ou a revisão.',
      409
    );
  }

  // Edição concorrente: o cliente manda o `updatedAt` que carregou; se o
  // documento já mudou desde então, recusa em vez de sobrescrever em silêncio.
  if (body?.updatedAt) {
    const storedAt = current.updatedAt
      ? new Date(current.updatedAt).getTime()
      : 0;
    if (storedAt && storedAt !== new Date(String(body.updatedAt)).getTime()) {
      throw new SheetEditError('Esta ficha foi alterada em outro lugar.', 409);
    }
  } else if ('equipment' in data && current.updatedAt) {
    // Equipment holds the gil: without the loaded version, a stale form would
    // undo a purchase.
    throw new SheetEditError(
      'Recarregue a página antes de salvar o equipamento.',
      409
    );
  }

  normalizeStats(data, current as unknown as Record<string, unknown>);
  normalizeSpellDC(data, current as unknown as Record<string, unknown>);

  // Why the staff adds a spell the archetype could not learn (audit only).
  const casting = data.playerSpellcasting as
    | Record<string, unknown>
    | undefined;
  const spellReason = String(casting?.staffReason ?? '')
    .trim()
    .slice(0, 600);
  if (casting) delete casting.staffReason;

  // Confere as escolhas pendentes ANTES de qualquer escrita: uma inválida
  // derruba o salvamento inteiro, sem gravar o resto pela metade.
  let picks: Awaited<ReturnType<typeof checkStaffPicks>> = null;
  try {
    picks = await checkStaffPicks(id, picksIn);
  } catch (error) {
    if (error instanceof PendingPickError) {
      throw new SheetEditError(error.message, error.status);
    }
    throw error;
  }

  // Raça e talentos recusados com a mensagem de quem os conferiu (400): é o
  // cliente que mandou uma escolha inválida.
  const before = await rawSheet(id);
  assertHiddenPoolsUntouched(current, before, data);
  // Before the spells: Order and spells saved together are judged together.
  const classPicks =
    hasClassPicks && before
      ? await planStaffClassPicks(before, data, fields.classPicks)
      : {};
  const nextPicks =
    'classPicks' in classPicks ? classPicks.classPicks : before?.classPicks;
  const outside = before
    ? await staffOutsideSpells(before, data, nextPicks)
    : [];
  if (outside.length && !spellReason) {
    throw new SheetEditError(
      `Fora da regra, falta a justificativa: ${outside.join(', ')}.`
    );
  }
  // Reconversion: what only the lost Order or Domains taught leaves the sheet,
  // once the staff has seen the list.
  if (before && (hasClassPicks || 'archetype' in data)) {
    await dropReconvertedSpells(
      before,
      data,
      nextPicks,
      body.confirmSpellRemoval
    );
  }
  let updated;
  let speed: Awaited<ReturnType<typeof planSheetSpeed>> | null = null;
  try {
    // Before the speed plan, which merges into `data.combat` when there is one.
    if (before) {
      await applyKitConPools(
        before,
        data,
        'classPicks' in classPicks ? classPicks.classPicks : undefined
      );
    }
    if (before) speed = await planSheetSpeed(before, data, fields);
    const origin =
      hasOrigin && before ? await planStaffOrigin(before, fields) : null;
    const set = { ...speed?.set, ...origin?.set, ...classPicks };
    const unset = { ...speed?.unset, ...origin?.unset };
    updated =
      Object.keys(data).length > 0 ||
      Object.keys(set).length > 0 ||
      Object.keys(unset).length > 0
        ? await updatePlayerById(id, data, {
            isStaff: true,
            set,
            unset,
            // A purchase between the read above and this write must win.
            ...(current.updatedAt
              ? { where: { updatedAt: current.updatedAt } }
              : {}),
          })
        : current;
    // With no `updatedAt` there was no condition: nothing matched means gone.
    if (
      !updated &&
      current.updatedAt &&
      (await PlayerModel.exists({ _id: id }))
    ) {
      throw new SheetEditError('Esta ficha foi alterada em outro lugar.', 409);
    }
    if (picks) {
      await writeStaffPicks(id, picks);
      // A ficha devolvida tem de trazer as escolhas já derivadas.
      updated = await getPlayerById(id);
    }
  } catch (error) {
    if (error instanceof PlayerSheetError) {
      throw new SheetEditError(
        error.message,
        error.name === 'UniqueConflictError' ? 409 : 400
      );
    }
    throw error;
  }
  if (!updated) throw new SheetEditError('Ficha não encontrada', 404);
  // Why the staff used a locked option of a class 2.0.
  const kitReason = String(
    (fields.classPicks as { reason?: unknown } | null)?.reason ?? ''
  )
    .trim()
    .slice(0, 300);
  const reason = [picks?.reason, kitReason, outside.length ? spellReason : '']
    .filter(Boolean)
    .join(' · ');
  await recordAudit(id, before, () => rawSheet(id), actor, 'embed-edit', {
    ...(reason ? { reason } : {}),
    ...(speed?.change ? { extra: [speed.change] } : {}),
  });
  return updated;
}
