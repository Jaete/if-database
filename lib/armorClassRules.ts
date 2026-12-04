import type { ItemAbility } from '../services/itemTopic.service';

/**
 * Regras de classe que somam à CA (Dançarino, Lâmina Fantasma, Ceifador
 * Temporal…). Só dados: a conta fica em `lib/combatMath.ts`, que aceita
 * qualquer atributo (uma classe futura pode usar CON). Valem só quando a ficha
 * cumpre `requires`.
 *
 * O `level` das regras é o nível na classe. Vale o texto das habilidades
 * "Bônus de CA" no banco; a redução à metade de quem tem nível em outra classe
 * não é aplicada.
 */

export interface IAcClassRule {
  key: string;
  label: string;
  classSlug: string;
  // Sem arquétipo, a regra é da classe inteira.
  archetypeSlug?: string;
  minLevel: number;
  ability: ItemAbility;
  // Degraus do bônus fixo: vale o maior `value` cujo `level` já foi atingido.
  flatByLevel: readonly { level: number; value: number }[];
  requires: { noArmor: boolean; noShield: boolean };
}

export const AC_CLASS_RULES: readonly IAcClassRule[] = [
  {
    key: 'dancarino-bonus-ca',
    label: 'Dançarino',
    classSlug: 'dancarino',
    minLevel: 1,
    ability: 'cha',
    flatByLevel: [
      { level: 5, value: 1 },
      { level: 10, value: 2 },
      { level: 15, value: 3 },
      { level: 20, value: 4 },
    ],
    requires: { noArmor: true, noShield: true },
  },
  {
    key: 'lamina-fantasma-bonus-ca',
    label: 'Lâmina Fantasma',
    classSlug: 'ilusionista',
    archetypeSlug: 'lamina-fantasma',
    minLevel: 5,
    ability: 'cha',
    flatByLevel: [
      { level: 5, value: 1 },
      { level: 10, value: 2 },
      { level: 15, value: 3 },
      { level: 20, value: 4 },
    ],
    requires: { noArmor: true, noShield: true },
  },
  {
    key: 'ceifador-temporal-bonus-ca',
    label: 'Ceifador Temporal',
    classSlug: 'mago-do-tempo',
    archetypeSlug: 'ceifador-temporal',
    minLevel: 3,
    ability: 'int',
    flatByLevel: [
      { level: 7, value: 1 },
      { level: 13, value: 2 },
      { level: 19, value: 3 },
    ],
    requires: { noArmor: true, noShield: true },
  },
];

/** O bônus fixo da regra no nível: 0 antes do primeiro degrau. */
export const flatBonusAt = (rule: IAcClassRule, level: number): number =>
  rule.flatByLevel.reduce(
    (best, step) => (level >= step.level ? Math.max(best, step.value) : best),
    0
  );

/** As regras que valem para a classe (e o arquétipo) já no nível dado. */
export function classAcRules(
  classSlug: string | null | undefined,
  archetypeSlug: string | null | undefined,
  level: number
): IAcClassRule[] {
  if (!classSlug) return [];
  return AC_CLASS_RULES.filter(
    (rule) =>
      rule.classSlug === classSlug &&
      level >= rule.minLevel &&
      (!rule.archetypeSlug || rule.archetypeSlug === archetypeSlug)
  );
}
