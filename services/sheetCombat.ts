import {
  sanitizeAcAdjustments,
  sanitizeAcOverride,
  sanitizeWeaponOverrides,
} from '../lib/combatMath';
import { EquipmentError } from '../lib/sheetItems';
import { PlayerSheetError } from './playerSheetLinks.service';

/**
 * A conta de combate na ficha, do lado do servidor: os ajustes e a CA fixada
 * da staff, a marca "usar o cálculo" e a decisão de proficiência por categoria
 * de arma. Tudo é conferido aqui antes de gravar; a CA calculada e a linha da
 * arma nunca são gravadas (saem do equipamento a cada leitura).
 *
 * Sem 'use server' de propósito, como sheetEquipment: só outros serviços chamam.
 */

type Raw = Record<string, unknown>;

const isRaw = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);

export interface IStoredCombat {
  combat?: unknown;
  proficiencies?: unknown;
}

/**
 * Confere e normaliza `combat.acAdjustments`, `combat.acOverride`,
 * `combat.acLegacyAck` e `proficiencies.weaponOverrides` do corpo. Altera
 * `update`. O cliente reenvia a subárvore inteira, mas outro escritor pode
 * mandar `combat` ou `proficiencies` sem essas chaves: chave ausente mantém o
 * guardado, valor explícito (`[]`, `null`, `{}`) substitui. Erro vira
 * `PlayerSheetError` (400).
 */
export function prepareCombatWrite(
  stored: IStoredCombat | null | undefined,
  update: Raw
): void {
  try {
    if ('combat' in update && isRaw(update.combat)) {
      const combat: Raw = { ...update.combat };
      const before = isRaw(stored?.combat) ? stored.combat : {};
      if ('acAdjustments' in combat) {
        combat.acAdjustments = sanitizeAcAdjustments(combat.acAdjustments);
      } else if ('acAdjustments' in before) {
        combat.acAdjustments = before.acAdjustments;
      }
      if ('acOverride' in combat) {
        combat.acOverride = sanitizeAcOverride(combat.acOverride);
      } else if ('acOverride' in before) {
        combat.acOverride = before.acOverride;
      }
      if ('acLegacyAck' in combat) {
        if (typeof combat.acLegacyAck !== 'boolean') {
          throw new EquipmentError(
            'CA: a confirmação deve ser verdadeiro ou falso.'
          );
        }
      } else if ('acLegacyAck' in before) {
        combat.acLegacyAck = before.acLegacyAck;
      }
      update.combat = combat;
    }

    if ('proficiencies' in update && isRaw(update.proficiencies)) {
      const prof: Raw = { ...update.proficiencies };
      const before = isRaw(stored?.proficiencies) ? stored.proficiencies : {};
      if ('weaponOverrides' in prof) {
        prof.weaponOverrides = sanitizeWeaponOverrides(prof.weaponOverrides);
      } else if ('weaponOverrides' in before) {
        prof.weaponOverrides = before.weaponOverrides;
      }
      update.proficiencies = prof;
    }
  } catch (error) {
    if (error instanceof EquipmentError) {
      throw new PlayerSheetError(error.message);
    }
    throw error;
  }
}

/** O que `prepareCombatWrite` precisa do documento antes da alteração. */
export const COMBAT_STORED_FIELDS = 'combat proficiencies';
