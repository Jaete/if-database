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
import { planStaffSpeed } from './sheetSpeed.service';
import { planStaffOrigin } from './crossEvolution.service';
import CharacterClassModel from '../db/classes/classes';
import PlayerModel from '../db/players/players';
import type { IClassKit } from '../db/classDrafts/classKit.d';
import type { IClassPicks } from '../db/players/player.d';
import { KitRuleError } from '../lib/levelUpKit';
import { staffClassPicks } from './levelUpKit.service';
import { staffOutsideSpells } from './kitSpells.service';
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

export class SheetEditError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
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

/**
 * A edição livre da ficha pela staff (o PUT do embed): grava os campos
 * graváveis, confere raça, classe, magias e talentos, e audita o antes → depois.
 * A permissão (staff, nunca a dona) é conferida por quem chama.
 */
export async function staffEditSheet(
  id: string,
  body: { fields?: unknown; updatedAt?: unknown },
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
  const outside = before ? await staffOutsideSpells(before, data) : [];
  if (outside.length && !spellReason) {
    throw new SheetEditError(
      `Fora da regra, falta a justificativa: ${outside.join(', ')}.`
    );
  }
  let updated;
  let speed: Awaited<ReturnType<typeof planStaffSpeed>> = null;
  try {
    // Before the speed plan, which merges into `data.combat` when there is one.
    const classPicks =
      hasClassPicks && before
        ? await planStaffClassPicks(before, data, fields.classPicks)
        : {};
    if (before) {
      await applyKitConPools(
        before,
        data,
        'classPicks' in classPicks ? classPicks.classPicks : undefined
      );
    }
    if (hasSpeed && before) {
      speed = await planStaffSpeed(before, data, fields.staffSpeed);
    }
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
    ...(speed ? { extra: [speed.change] } : {}),
  });
  return updated;
}
