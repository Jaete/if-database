import type { IKitWeaponMatch } from '../db/classes/classKit.d';
import { weaponMatches, weaponRestricted } from './classRules/proficiencies';
import type { ItemAbility, ItemEffect } from '../services/itemTopic.service';
import type { IAcClassRule } from './armorClassRules';
import { flatBonusAt } from './armorClassRules';
import {
  ABILITY_LABELS,
  ELEMENT_LABELS,
  rangeWithRefine,
  validModes,
  validTwoHand,
  withTierBonus,
} from './itemFormat';
import type { ItemSlot } from '../db/items/item.d';
import {
  EquipmentError,
  copyTitle,
  isVersatile,
  readSlot,
  slotLabel,
  type Equipment,
  type IItemSnapshot,
  type ISlotCopy,
} from './sheetItems';

/**
 * A conta de combate de quem tem itens na ficha: CA e linha da arma. Puro,
 * sem banco nem React. Só lê o retrato da cópia (`snapshot`), nunca o
 * catálogo. O `enhancementBonus` do retrato não entra em nenhuma conta: vale
 * null em linhas inteiras e 2 em todo escudo. O +N do tier é `damage.bonus` e
 * `armor.bonus`.
 */

export type AbilityMods = Partial<Record<ItemAbility, number>>;

const modOf = (mods: AbilityMods, key: ItemAbility) => mods[key] ?? 0;

export interface IPart {
  label: string;
  value: number;
  source: string;
}

export interface ICombatWarning {
  type: string;
  message: string;
}

// ─── Ajustes e CA fixada da staff ──────────────────────────────────────────

export interface IAcAdjustment {
  value: number;
  reason: string;
}

export const MAX_AC_ADJUSTMENTS = 10;
export const AC_ADJUSTMENT_LIMIT = 20;
export const MAX_AC_ADJUSTMENT_REASON = 80;
export const AC_OVERRIDE_MAX = 60;
export const MAX_AC_OVERRIDE_REASON = 120;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

const cleanReason = (raw: unknown, max: number, what: string): string => {
  const reason = typeof raw === 'string' ? raw.trim() : '';
  if (!reason) throw new EquipmentError(`${what}: o motivo é obrigatório.`);
  if (reason.length > max) {
    throw new EquipmentError(`${what}: o motivo passa de ${max} caracteres.`);
  }
  return reason;
};

/** Valida os ajustes de CA; vazio ou ausente vale `[]`. Recusa o que foge dos limites. */
export function sanitizeAcAdjustments(raw: unknown): IAcAdjustment[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new EquipmentError('Ajustes de CA: formato inválido.');
  }
  if (raw.length > MAX_AC_ADJUSTMENTS) {
    throw new EquipmentError(`Ajustes de CA: no máximo ${MAX_AC_ADJUSTMENTS}.`);
  }
  return raw.map((entry) => {
    if (!isRecord(entry)) {
      throw new EquipmentError('Ajustes de CA: formato inválido.');
    }
    const { value } = entry;
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value === 0 ||
      Math.abs(value) > AC_ADJUSTMENT_LIMIT
    ) {
      throw new EquipmentError(
        `Ajuste de CA: o valor deve ser um inteiro de −${AC_ADJUSTMENT_LIMIT} a ${AC_ADJUSTMENT_LIMIT}, diferente de 0.`
      );
    }
    return {
      value,
      reason: cleanReason(
        entry.reason,
        MAX_AC_ADJUSTMENT_REASON,
        'Ajuste de CA'
      ),
    };
  });
}

/** Valida a CA fixada; ausente ou nula vale `null`. */
export function sanitizeAcOverride(raw: unknown): IAcAdjustment | null {
  if (raw === undefined || raw === null) return null;
  if (!isRecord(raw)) {
    throw new EquipmentError('CA fixada: formato inválido.');
  }
  const { value } = raw;
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > AC_OVERRIDE_MAX
  ) {
    throw new EquipmentError(
      `CA fixada: o valor deve ser um inteiro de 0 a ${AC_OVERRIDE_MAX}.`
    );
  }
  return {
    value,
    reason: cleanReason(raw.reason, MAX_AC_OVERRIDE_REASON, 'CA fixada'),
  };
}

// ─── Decisão da staff sobre proficiência ───────────────────────────────────

export type WeaponOverrides = Record<string, boolean>;

export const MAX_WEAPON_OVERRIDES = 80;
const CATEGORY_KEY = /^[a-z0-9][a-z0-9_-]{0,60}(:[a-z0-9][a-z0-9_-]{0,60})?$/i;

/**
 * Valida a decisão de proficiência por categoria de arma
 * (`proficiencies.weaponOverrides`): chave de categoria, valor booleano.
 * Ausente ou nulo vale `{}`.
 */
export function sanitizeWeaponOverrides(raw: unknown): WeaponOverrides {
  if (raw === undefined || raw === null) return {};
  if (!isRecord(raw)) {
    throw new EquipmentError('Proficiência de arma: formato inválido.');
  }
  const entries = Object.entries(raw);
  if (entries.length > MAX_WEAPON_OVERRIDES) {
    throw new EquipmentError('Proficiência de arma: categorias demais.');
  }
  const out: WeaponOverrides = {};
  for (const [key, value] of entries) {
    if (!CATEGORY_KEY.test(key)) {
      throw new EquipmentError(
        'Proficiência de arma: categoria de arma inválida.'
      );
    }
    if (typeof value !== 'boolean') {
      throw new EquipmentError(
        'Proficiência de arma: o valor deve ser verdadeiro ou falso.'
      );
    }
    out[key] = value;
  }
  return out;
}

// ─── Classe de armadura ────────────────────────────────────────────────────

export interface IArmorClassInput {
  /** Os 8 espaços como a ficha os guarda (cópia, texto antigo ou vazio). */
  slots: Equipment;
  mods: AbilityMods;
  /** Nível na classe, para o bônus fixo das regras de classe. */
  level: number;
  classRules?: readonly IAcClassRule[];
  /** Class formulas with no armor and no shield: 10 + the attributes of one. */
  unarmored?: { label: string; formulas: readonly (readonly ItemAbility[])[] };
  adjustments?: unknown;
  override?: unknown;
  /** A CA digitada na ficha antiga; só vale no modo `legacy`. */
  legacyAc?: unknown;
}

/** Uma parcela da conta, já com a procedência e o nome curto da linha. */
export interface IAcPart extends IPart {
  /** O nome da parcela dentro do grupo: "base", "DES", "refino". */
  term: string;
  /** Observação curta: "máx 2 · DES é +3". */
  note?: string;
}

/** As parcelas de uma mesma origem: a armadura, o escudo, um efeito, a classe. */
export interface IAcGroup {
  key: string;
  /** "Armadura · torso", "Regra de classe", "Ajustes da staff". */
  kind: string;
  name: string;
  /** O espaço que origina o grupo (para destacar a placa); null nos outros. */
  slot: ItemSlot | null;
  /** Mostrado sem sinal: a armadura e a base substituem, não acrescentam. */
  absolute: boolean;
  adjustment: boolean;
  subtotal: number;
  parts: IAcPart[];
}

/** O que existe na ficha mas não soma na CA, e por quê ("Não somam"). */
export interface IAcSkipped {
  names: string[];
  reason: string;
}

export interface IArmorClass {
  total: number;
  mode: 'computed' | 'override' | 'legacy';
  parts: IAcPart[];
  groups: IAcGroup[];
  skipped: IAcSkipped[];
  /** A CA do cálculo, mesmo com a fixada por cima; null em ficha antiga. */
  calculated: number | null;
  /** A CA fixada pela staff, quando há. */
  override: IAcAdjustment | null;
  legacyValue?: number;
  /** O texto antigo no torso ou no escudo, quando a ficha é antiga. */
  legacyNames: string[];
  warnings: ICombatWarning[];
}

interface IAcEffect {
  label: string;
  term: string;
  value: number;
}

/** Efeitos de CA de um espaço: "modificador de CA" dos efeitos e dos nomeados. */
function acEffects(copy: ISlotCopy): IAcEffect[] {
  const out: IAcEffect[] = [];
  const push = (
    effects: readonly ItemEffect[],
    label: string,
    term: string
  ) => {
    for (const e of effects) {
      if (e.type === 'modifier' && e.target === 'ac' && e.unit !== 'percent') {
        out.push({ label, term, value: e.value });
      }
    }
  };
  push(copy.snapshot.effects, copyTitle(copy), 'efeito de CA');
  for (const named of copy.snapshot.namedEffects) {
    push(
      named.mechanics ?? [],
      `${named.name} (${copyTitle(copy)})`,
      named.name
    );
  }
  return out;
}

/** Catalog category of the pieces that are not armor. */
const CLOTHING_CATEGORY = 'vestimentas-e-robes';

const SLOT_ORDER = [
  'torso',
  'offhand',
  'hand',
  'head',
  'legs',
  'feet',
  'accessory1',
  'accessory2',
] as const;

const NON_COMBAT_SLOTS: readonly string[] = [
  'head',
  'legs',
  'feet',
  'accessory1',
  'accessory2',
];

/** "+3" / "−1" / "0": o número com sinal, como a mesa lê. */
export const signed = (n: number): string =>
  n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0';

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Texto antigo que é escudo (o resto na mão secundária é arma). */
const LEGACY_SHIELD = /\b(escudo|broquel|paves|shield)\b/;

export const isLegacyShield = (name: string): boolean =>
  LEGACY_SHIELD.test(fold(name));

function baseArmorClass(
  input: IArmorClassInput,
  adjustments: IAcAdjustment[]
): IArmorClass {
  const { slots, mods, level } = input;
  const warnings: ICombatWarning[] = [];

  const reads = Object.fromEntries(
    SLOT_ORDER.map((slot) => [slot, readSlot(slots[slot])])
  ) as Record<(typeof SLOT_ORDER)[number], ReturnType<typeof readSlot>>;

  // Texto antigo na mão secundária só trava a CA se for escudo; arma não dá CA.
  const legacyShield =
    reads.offhand.kind === 'legacy' && isLegacyShield(reads.offhand.name);
  const legacyOffhand = legacyShield ? reads.offhand : null;
  if (reads.torso.kind === 'legacy' || legacyOffhand) {
    const typed = Number(input.legacyAc);
    const legacyValue =
      input.legacyAc !== null &&
      input.legacyAc !== undefined &&
      input.legacyAc !== '' &&
      Number.isFinite(typed)
        ? typed
        : undefined;
    return {
      total: legacyValue ?? 0,
      mode: 'legacy',
      parts: [],
      groups: [],
      skipped: [],
      calculated: null,
      override: null,
      ...(legacyValue !== undefined ? { legacyValue } : {}),
      legacyNames: [reads.torso, legacyOffhand].flatMap((r) =>
        r?.kind === 'legacy' ? [r.name] : []
      ),
      warnings,
    };
  }

  const parts: IAcPart[] = [];
  const groups: IAcGroup[] = [];
  const add = (
    group: Pick<IAcGroup, 'key' | 'kind' | 'name'> &
      Partial<Pick<IAcGroup, 'slot' | 'absolute' | 'adjustment'>>,
    part: IAcPart
  ) => {
    let found = groups.find((g) => g.key === group.key);
    if (!found) {
      found = {
        slot: null,
        absolute: false,
        adjustment: false,
        ...group,
        subtotal: 0,
        parts: [],
      };
      groups.push(found);
    }
    found.parts.push(part);
    found.subtotal += part.value;
    parts.push(part);
  };
  const dex = modOf(mods, 'dex');

  const torso = reads.torso.kind === 'copy' ? reads.torso.copy : null;
  const worn =
    torso?.snapshot.armor && torso.snapshot.armor.base !== null
      ? torso.snapshot.armor
      : null;
  // Clothing is not armor for a class formula, which also asks for no shield.
  const clothing =
    torso?.snapshot.categoryKey.split(':').pop() === CLOTHING_CATEGORY;
  const shielded =
    reads.offhand.kind === 'copy' &&
    reads.offhand.copy.snapshot.kind === 'shield';
  const sumOf = (keys: readonly ItemAbility[]) =>
    keys.reduce((sum, key) => sum + modOf(mods, key), 0);
  const formula =
    input.unarmored && !shielded && (!worn || clothing)
      ? [...input.unarmored.formulas].sort((a, b) => sumOf(b) - sumOf(a))[0]
      : undefined;
  // Formulas never add up: a better one of the clothing itself stays.
  const unarmored =
    formula &&
    !(
      worn &&
      worn.base !== null &&
      worn.base > 10 &&
      worn.base + (worn.addDex ? Math.min(dex, worn.dexCap ?? dex) : 0) >
        10 + sumOf(formula)
    )
      ? formula
      : undefined;
  const armor = unarmored ? null : worn;
  if (unarmored) {
    const group = {
      key: 'unarmored',
      kind: 'Sem armadura',
      name: input.unarmored!.label,
      absolute: true,
    };
    add(group, { label: 'Base', value: 10, source: 'base', term: 'base' });
    for (const key of unarmored) {
      const abbr = ABILITY_LABELS[key] ?? key;
      add(group, {
        label: abbr,
        value: modOf(mods, key),
        source: 'ability',
        term: abbr,
      });
    }
    // What the clothing is worth beyond its own formula.
    if (torso && worn && (worn.bonus || torso.refine > 0)) {
      const piece = {
        key: 'clothing',
        kind: 'Vestimenta · torso',
        name: copyTitle(torso),
        slot: 'torso' as ItemSlot,
      };
      if (worn.bonus) {
        add(piece, {
          label: 'Bônus do tier',
          value: worn.bonus,
          source: 'armor',
          term: 'bônus da vestimenta',
        });
      }
      if (torso.refine > 0) {
        add(piece, {
          label: 'Refino',
          value: torso.refine,
          source: 'refine',
          term: 'refino',
        });
      }
    }
  } else if (torso && armor && armor.base !== null) {
    const group = {
      key: 'armor',
      kind: 'Armadura · torso',
      name: copyTitle(torso),
      slot: 'torso' as ItemSlot,
      absolute: true,
    };
    add(group, {
      label: copyTitle(torso),
      value: armor.base,
      source: 'armor',
      term: 'base',
    });
    if (armor.addDex) {
      const applied = armor.dexCap !== null ? Math.min(dex, armor.dexCap) : dex;
      add(group, {
        label: armor.dexCap !== null ? `DES (máx ${armor.dexCap})` : 'DES',
        value: applied,
        source: 'ability',
        term: 'DES',
        ...(armor.dexCap !== null
          ? {
              note: `máx ${armor.dexCap}${dex > armor.dexCap ? ` · DES é ${signed(dex)}` : ''}`,
            }
          : {}),
      });
    }
    if (armor.bonus) {
      add(group, {
        label: 'Bônus do tier',
        value: armor.bonus,
        source: 'armor',
        term: 'bônus da armadura',
      });
    }
    if (torso.refine > 0) {
      add(group, {
        label: 'Refino',
        value: torso.refine,
        source: 'refine',
        term: 'refino',
      });
    }
  } else {
    const group = {
      key: 'base',
      kind: 'Sem armadura',
      name: 'Base',
      absolute: true,
    };
    add(group, { label: 'Base', value: 10, source: 'base', term: 'base' });
    add(group, { label: 'DES', value: dex, source: 'ability', term: 'DES' });
  }

  const offhand = reads.offhand.kind === 'copy' ? reads.offhand.copy : null;
  const hasShield = !!offhand && offhand.snapshot.kind === 'shield';
  if (offhand && hasShield) {
    const group = {
      key: 'shield',
      kind: 'Escudo · mão secundária',
      name: copyTitle(offhand),
      slot: 'offhand' as ItemSlot,
    };
    add(group, {
      label: copyTitle(offhand),
      value: offhand.snapshot.armor?.bonus ?? 2,
      source: 'shield',
      term: 'escudo',
    });
    if (offhand.refine > 0) {
      add(group, {
        label: 'Refino do escudo',
        value: offhand.refine,
        source: 'refine',
        term: 'refino',
      });
    }
  }

  const skipped: IAcSkipped[] = [];
  const noEffect: string[] = [];
  for (const slot of SLOT_ORDER) {
    const read = reads[slot];
    if (read.kind !== 'copy') continue;
    const effects = acEffects(read.copy);
    for (const e of effects) {
      add(
        {
          key: `effect:${slot}`,
          kind: `Efeito · ${slotLabel(slot).toLowerCase()}`,
          name: copyTitle(read.copy),
          slot,
        },
        { label: e.label, value: e.value, source: 'effect', term: e.term }
      );
    }
    if (effects.length === 0 && NON_COMBAT_SLOTS.includes(slot)) {
      noEffect.push(copyTitle(read.copy));
    }
  }
  if (noEffect.length > 0) {
    skipped.push({
      names: noEffect,
      reason: 'cabeça, pernas, pés e acessórios só entram por efeito de CA',
    });
  }
  if (offhand && !hasShield && offhand.snapshot.weapon) {
    skipped.push({
      names: [copyTitle(offhand)],
      reason: 'arma na mão secundária não dá CA',
    });
  }

  for (const rule of input.classRules ?? []) {
    if (level < rule.minLevel) continue;
    if (
      (rule.requires.noArmor && armor) ||
      (rule.requires.noShield && hasShield)
    ) {
      skipped.push({
        names: [rule.label],
        reason: 'só sem armadura e sem escudo',
      });
      continue;
    }
    const group = {
      key: `class:${rule.key}`,
      kind: 'Regra de classe',
      name: rule.label,
    };
    // "Se houver": modificador negativo não tira CA.
    const ability = Math.max(0, modOf(mods, rule.ability));
    if (ability > 0) {
      const abbr = ABILITY_LABELS[rule.ability] ?? rule.ability;
      add(group, {
        label: `${rule.label}: ${abbr}`,
        value: ability,
        source: 'class',
        term: abbr,
      });
    }
    const flat = flatBonusAt(rule, level);
    if (flat > 0) {
      add(group, {
        label: `${rule.label}: nível ${level}`,
        value: flat,
        source: 'class',
        term: `nível ${level}`,
      });
    }
  }

  for (const adjustment of adjustments) {
    add(
      {
        key: 'adjustments',
        kind: 'Ajustes da staff',
        name: 'Ajustes',
        adjustment: true,
      },
      {
        label: adjustment.reason,
        value: adjustment.value,
        source: 'adjustment',
        term: adjustment.reason,
      }
    );
  }

  const total = parts.reduce((sum, p) => sum + p.value, 0);
  return {
    total,
    mode: 'computed',
    parts,
    groups,
    skipped,
    calculated: total,
    override: null,
    legacyNames: [],
    warnings,
  };
}

/**
 * CA = (armadura no torso, ou 10 + DES) + escudo na mão secundária + efeitos
 * de CA de qualquer item equipado + regras de classe + ajustes da staff. A CA
 * fixada vence tudo, mas a conta continua em `groups` (para aparecer riscada);
 * texto antigo no torso ou no escudo mostra a CA digitada.
 */
export function computeArmorClass(input: IArmorClassInput): IArmorClass {
  const adjustments = sanitizeAcAdjustments(input.adjustments);
  const override = sanitizeAcOverride(input.override);
  const base = baseArmorClass(input, adjustments);
  if (!override) return base;
  return { ...base, total: override.value, mode: 'override', override };
}

/** A mão secundária está livre: nada nela (nem escudo, arma ou texto antigo). */
export const isOffhandEmpty = (slots: Equipment): boolean =>
  readSlot(slots.offhand).kind === 'empty';

// ─── Linha da arma ─────────────────────────────────────────────────────────

/** "Bastões" → "bastao", "Armas de Haste" → "arma de haste". */
const singular = (text: string) =>
  fold(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) =>
      w.endsWith('oes') ? `${w.slice(0, -3)}ao` : w.replace(/s$/, '')
    )
    .join(' ');

// Nome comum no texto de proficiência, além do nome da categoria.
const CATEGORY_ALIASES: Record<string, string[]> = {
  'arma de fogo antiga e moderna': ['arma de fogo'],
};

const TRAINING = '(?:simples|marcia(?:l|is)|exoticas?)';

// Só o item inteiro: "Armas marciais de Acuidade" não libera todas.
const TRAINING_ITEM = new RegExp(
  `^armas? ${TRAINING}(?:(?: ?, ?| e )(?:armas? )?${TRAINING})*\\.?$`
);

const TRAINING_WORD: Record<string, RegExp> = {
  simples: /\bsimples\b/,
  marcial: /\bmarcia(l|is)\b/,
  exotica: /\bexoticas?\b/,
};

/** Um item escrito à mão que nomeia o treino da arma ("Armas marciais"). */
function namesTraining(
  weapons: string | readonly string[],
  training: string
): boolean {
  const word = TRAINING_WORD[fold(training)];
  if (!word) return false;
  const items =
    typeof weapons === 'string' ? weapons.split(/[;\n]/) : [...weapons];
  return items.some((item) => {
    const text = fold(String(item)).trim();
    return TRAINING_ITEM.test(text) && word.test(text);
  });
}

/**
 * O texto livre de proficiências reconhece a categoria da arma, o treino dela
 * ou "todas as armas". A decisão da staff (`override`) vale antes do texto.
 */
export function isProficientWith(
  weapons: string | readonly string[] | null | undefined,
  categoryName: string,
  override?: boolean | null,
  training?: string
): boolean {
  if (typeof override === 'boolean') return override;
  const text = Array.isArray(weapons) ? weapons.join(', ') : (weapons ?? '');
  if (typeof text !== 'string' || !text.trim()) return false;
  if (/\btodas as armas\b/.test(fold(text))) return true;
  if (training && namesTraining(weapons!, training)) return true;
  const haystack = ` ${singular(text)} `;
  const name = singular(categoryName);
  return [name, ...(CATEGORY_ALIASES[name] ?? [])].some((n) =>
    haystack.includes(` ${n} `)
  );
}

const RANGED_CATEGORIES = new Set([
  'arcos',
  'bestas',
  'rifles',
  'fuzil',
  'pistolas',
  'armas-de-fogo-antigas-e-modernas',
  'armas-de-fogo',
  'boomerang',
]);

/** Arma à distância: categoria de disparo ou propriedade "Distância: …". */
export const isRangedWeapon = (
  snapshot: Pick<IItemSnapshot, 'categoryKey' | 'properties'>
): boolean =>
  RANGED_CATEGORIES.has(snapshot.categoryKey.split(':').pop() ?? '') ||
  snapshot.properties.some((p) => /^dist[aâ]ncia\b/i.test(p));

const hasProperty = (
  snapshot: Pick<IItemSnapshot, 'properties'>,
  name: RegExp
) => snapshot.properties.some((p) => name.test(fold(p)));

export interface IDamageLine {
  /** "1d12 + DES 3 + 6 + refino 2 = 1d12+11" */
  text: string;
  /** "1d12+11", ou só o número em dano fixo. */
  expression: string;
  /** Os dados ("1d12"), ou null quando o dano é fixo. */
  dice: string | null;
  flat: number;
  parts: { label: string; value: number }[];
}

export interface IDamageExtra {
  dice: string;
  element: string | null;
  elementLabel: string | null;
}

export interface IWeaponLine {
  damage: IDamageLine;
  extras: IDamageExtra[];
  critExtras: IDamageExtra[];
  critMultiplier: number;
  attack: {
    total: number;
    parts: IPart[];
    proficient: boolean;
    /** O texto das proficiências reconhece a categoria (sem a decisão da staff). */
    recognized: boolean;
    /** A decisão da staff para a categoria, ou null. */
    override: boolean | null;
  };
  /** O atributo que entrou na conta, e por quê; null em arma sem atributo. */
  ability: {
    key: ItemAbility;
    label: string;
    mod: number;
    reason: 'fixed' | 'highest' | 'finesse';
    /** The attributes compared, when the class sets them, not the weapon. */
    candidates?: ItemAbility[];
  } | null;
  /** The class's unarmed dice stand in for the weapon's own, shown here. */
  replacedDice?: string;
  /** O alcance já com o refino (só em arma à distância). */
  range: string | null;
  rangeBase: string | null;
  grip: 'one' | 'two';
  versatile: { oneHand: IDamageLine; twoHand: IDamageLine } | null;
  /** Modos de ataque (Gunblade, Chakram, Bumerangue); null nas armas normais. */
  modes:
    | { key: string; label: string; line: IDamageLine; range: string | null }[]
    | null;
  mode: string | null;
  modesKind: 'choice' | 'sequence' | null;
  warnings: ICombatWarning[];
}

export interface IWeaponLineOptions {
  mods: AbilityMods;
  proficiencyBonus: number;
  /** O texto livre de `proficiencies.weapons` da classe. */
  weaponProficiencies?: string | readonly string[] | null;
  /** Decisão da staff por categoria (`proficiencies.weaponOverrides`). */
  weaponOverrides?: Readonly<Record<string, boolean>> | null;
  /** Weapons the archetype makes the sheet proficient with. */
  weaponGrants?: readonly IKitWeaponMatch[];
  /** Unarmed dice of the class, for its body weapons. */
  martialArts?: IMartialArts;
  offhandEmpty: boolean;
  grip?: 'one' | 'two';
  /** Chave do modo ativo (armas com modos); padrão = primeiro modo. */
  mode?: string;
}

const labelOf = (key: ItemAbility) => ABILITY_LABELS[key] ?? key;

export interface IMartialArts {
  dice: string;
  categories: readonly string[];
  bodyWeapons: readonly string[];
  weapons: readonly string[];
}

const isNamed = (snapshot: IItemSnapshot, names: readonly string[]) =>
  names.some((name) =>
    ` ${singular(snapshot.name)} `.includes(` ${singular(name)} `)
  );

/** A martial attack takes the better of FOR and DES. */
function martialAbility(mods: AbilityMods): IWeaponLine['ability'] {
  const key: ItemAbility =
    modOf(mods, 'dex') > modOf(mods, 'str') ? 'dex' : 'str';
  return {
    key,
    label: labelOf(key),
    mod: modOf(mods, key),
    reason: 'highest',
    candidates: ['str', 'dex'],
  };
}

const averageOf = (dice: string | null) => {
  const found = dice?.match(/^(\d*)d(\d+)/i);
  return found ? (Number(found[1] || 1) * (Number(found[2]) + 1)) / 2 : 0;
};

function chooseAbility(
  snapshot: IItemSnapshot,
  mods: AbilityMods,
  damageOverride?: { abilities: ItemAbility[] }
): IWeaponLine['ability'] {
  const damage = damageOverride ?? snapshot.weapon!.damage;
  const listed = damage.abilities;
  if (listed.length === 0) return null;

  const finesse =
    hasProperty(snapshot, /^acuidade/) &&
    (listed.includes('str') || listed.includes('dex'));
  const candidates: ItemAbility[] = finesse ? ['str', 'dex'] : [...listed];
  let best = candidates[0];
  for (const key of candidates) {
    if (modOf(mods, key) > modOf(mods, best)) best = key;
  }
  const reason: 'fixed' | 'highest' | 'finesse' = finesse
    ? 'finesse'
    : candidates.length > 1
      ? 'highest'
      : 'fixed';
  return { key: best, label: labelOf(best), mod: modOf(mods, best), reason };
}

function damageLine(
  dice: string | null,
  fixed: number,
  ability: IWeaponLine['ability'],
  tierBonus: number,
  refine: number
): IDamageLine {
  const parts: { label: string; value: number }[] = [];
  if (ability) parts.push({ label: ability.label, value: ability.mod });
  if (tierBonus) parts.push({ label: 'bônus', value: tierBonus });
  if (refine > 0) parts.push({ label: 'refino', value: refine });
  const flat = fixed + parts.reduce((sum, p) => sum + p.value, 0);

  const pieces: string[] = [dice ?? String(fixed)];
  if (ability) pieces.push(`${ability.label} ${ability.mod}`);
  if (tierBonus) pieces.push(String(tierBonus));
  if (refine > 0) pieces.push(`refino ${refine}`);
  const expression = dice
    ? flat === 0
      ? dice
      : `${dice}${flat < 0 ? '' : '+'}${flat}`
    : String(flat);
  return {
    text: `${pieces.join(' + ')} = ${expression}`,
    expression,
    dice,
    flat,
    parts,
  };
}

const extraOf = (e: Extract<ItemEffect, { type: 'damage' }>): IDamageExtra => ({
  dice: e.dice,
  element: e.element ?? null,
  elementLabel: e.element ? (ELEMENT_LABELS[e.element] ?? e.element) : null,
});

/** "Versátil (2d6)" → { count: 2, die: 6 }. */
const versatileDice = (snapshot: IItemSnapshot) => {
  for (const p of snapshot.properties) {
    const m = fold(p).match(/^versatil\s*\(\s*(\d*)d(\d+)\s*\)/);
    if (m) return { count: Number(m[1] || 1), die: Number(m[2]) };
  }
  return null;
};

/**
 * A linha da arma: dano, extras (normais e de crítico), acerto, alcance e a
 * versão versátil. `null` quando a cópia não é arma. O modo de empunhar
 * (`grip`) só vale em arma versátil, e `two` exige a mão secundária vazia.
 */
export function computeWeaponLine(
  copy: Pick<ISlotCopy, 'snapshot' | 'refine'>,
  options: IWeaponLineOptions
): IWeaponLine | null {
  const { snapshot, refine } = copy;
  const weapon = snapshot.weapon;
  if (!weapon) return null;
  const { mods } = options;
  const warnings: ICombatWarning[] = [];
  const base = withTierBonus(weapon.damage, snapshot.tier);

  const diceOf = (count: number, die: number | null) =>
    die ? `${count}d${die}` : null;

  const effects: ItemEffect[] = [
    ...snapshot.effects,
    ...snapshot.namedEffects.flatMap((n) => n.mechanics ?? []),
  ];
  const damageEffects = effects.filter(
    (e): e is Extract<ItemEffect, { type: 'damage' }> => e.type === 'damage'
  );
  const extras = damageEffects.filter((e) => e.when !== 'crit').map(extraOf);
  const critExtras = damageEffects
    .filter((e) => e.when === 'crit')
    .map(extraOf);

  const { martialArts } = options;
  const inClass =
    !!martialArts &&
    martialArts.categories.includes(
      snapshot.categoryKey.split(':').pop() ?? ''
    );
  const bodyWeapon = inClass && isNamed(snapshot, martialArts.bodyWeapons);
  const classWeapon =
    bodyWeapon || (inClass && isNamed(snapshot, martialArts.weapons));

  const override = options.weaponOverrides?.[snapshot.categoryKey];
  const decided = typeof override === 'boolean' ? override : null;
  const restricted = !!options.weaponGrants?.some((match) =>
    weaponRestricted(match, snapshot)
  );
  const granted = !!options.weaponGrants?.some((match) =>
    weaponMatches(match, snapshot)
  );
  const recognized =
    classWeapon ||
    (!restricted &&
      isProficientWith(
        options.weaponProficiencies,
        snapshot.categoryName,
        null,
        String(snapshot.extra?.categoria ?? '')
      )) ||
    granted;
  const proficient = decided ?? recognized;
  if (decided === null && !recognized) {
    warnings.push({
      type: 'proficiency-unknown',
      message: restricted
        ? `${snapshot.name} exige concessão expressa de arquétipo ou outra fonte; o acerto vai sem proficiência.`
        : `Proficiência com ${snapshot.name} não reconhecida no texto da classe; o acerto vai sem ela.`,
    });
  }

  // ── Modos de ataque (Gunblade, Chakram, Bumerangue) ──────────────────────
  const weaponModes = validModes(weapon.modes);
  if (weaponModes) {
    const tieredModes = weaponModes.map((m) => ({
      ...m,
      damage: withTierBonus(m.damage, snapshot.tier),
    }));
    const activeKey = options.mode ?? tieredModes[0].key;
    const activeMode =
      tieredModes.find((m) => m.key === activeKey) ?? tieredModes[0];

    const modeAbility = chooseAbility(snapshot, mods, activeMode.damage);
    const activeLine = damageLine(
      diceOf(activeMode.damage.count, activeMode.damage.die),
      activeMode.damage.die ? 0 : (activeMode.damage.fixed ?? 0),
      modeAbility,
      activeMode.damage.bonus,
      refine
    );

    const isRanged = isRangedWeapon(snapshot);
    const computedModes = tieredModes.map((m) => {
      const mAbility = chooseAbility(snapshot, mods, m.damage);
      const mLine = damageLine(
        diceOf(m.damage.count, m.damage.die),
        m.damage.die ? 0 : (m.damage.fixed ?? 0),
        mAbility,
        m.damage.bonus,
        refine
      );
      const mRanged = m.ranged || isRanged;
      const mRange =
        mRanged && m.range
          ? rangeWithRefine(m.range, refine)
          : (m.range ?? null);
      return { key: m.key, label: m.label, line: mLine, range: mRange };
    });

    const activeIsRanged = activeMode.ranged || isRanged;
    const activeRangeBase = activeMode.range ?? null;
    const activeRange =
      activeIsRanged && activeRangeBase
        ? rangeWithRefine(activeRangeBase, refine)
        : activeRangeBase;

    const attackKey: ItemAbility = modeAbility?.key ?? 'dex';
    const attackParts: IPart[] = [
      {
        label: labelOf(attackKey),
        value: modOf(mods, attackKey),
        source: 'ability',
      },
    ];
    if (proficient) {
      attackParts.push({
        label: 'Proficiência',
        value: options.proficiencyBonus,
        source: 'proficiency',
      });
    }
    const activeModeBonus = activeMode.damage.bonus;
    if (activeModeBonus) {
      attackParts.push({
        label: 'Bônus da arma',
        value: activeModeBonus,
        source: 'tier',
      });
    }
    if (refine > 0) {
      attackParts.push({ label: 'Refino', value: refine, source: 'refine' });
    }

    return {
      damage: activeLine,
      extras,
      critExtras,
      critMultiplier:
        activeMode.damage.critMultiplier ?? base.critMultiplier ?? 2,
      attack: {
        total: attackParts.reduce((sum, p) => sum + p.value, 0),
        parts: attackParts,
        proficient,
        recognized,
        override: decided,
      },
      ability: modeAbility,
      range: activeRange ?? null,
      rangeBase: activeRangeBase,
      grip: 'one',
      versatile: null,
      modes: computedModes,
      mode: activeMode.key,
      modesKind: weapon.modesKind ?? null,
      warnings,
    };
  }

  // ── Caminho normal (sem modos) ────────────────────────────────────────────
  const ability = bodyWeapon
    ? martialAbility(mods)
    : chooseAbility(snapshot, mods);
  const ownDice = diceOf(base.count, base.die);
  // Either dice, never both: the better of the two.
  const martialDice =
    bodyWeapon && averageOf(martialArts!.dice) > averageOf(ownDice)
      ? martialArts!.dice
      : null;
  const oneHand = damageLine(
    martialDice ?? ownDice,
    martialDice || base.die ? 0 : (base.fixed ?? 0),
    ability,
    base.bonus,
    refine
  );

  // Dano de 2 mãos: a forma própria do fórum (`twoHand`, com bônus dela) ou,
  // sem ela, o "Versátil (NdY)" com o bônus da 1ª forma. Sem a propriedade
  // Versátil a arma não tem 2 mãos, mesmo que `twoHand` exista.
  const versatileProp = isVersatile(snapshot);
  const ownRaw = versatileProp ? validTwoHand(weapon.twoHand) : null;
  const own = ownRaw ? withTierBonus(ownRaw, snapshot.tier) : null;
  const dice = own ? null : versatileProp ? versatileDice(snapshot) : null;
  const twoForm = own
    ? {
        dice: diceOf(own.count, own.die),
        fixed: own.die ? 0 : (own.fixed ?? 0),
        bonus: own.bonus,
      }
    : dice
      ? { dice: diceOf(dice.count, dice.die), fixed: 0, bonus: base.bonus }
      : null;
  const twoHand = twoForm
    ? damageLine(twoForm.dice, twoForm.fixed, ability, twoForm.bonus, refine)
    : null;
  const versatile = twoForm;

  let grip: 'one' | 'two' = 'one';
  if (versatile && options.grip === 'two') {
    if (options.offhandEmpty) {
      grip = 'two';
    } else {
      warnings.push({
        type: 'two-hand-blocked',
        message:
          'Duas mãos só com a mão secundária vazia; o dano é o de uma mão.',
      });
    }
  }

  // Sem atributo na fórmula (fogo antigo, rifles), o acerto usa DES.
  const attackKey: ItemAbility = ability?.key ?? 'dex';
  const attackParts: IPart[] = [
    {
      label: labelOf(attackKey),
      value: modOf(mods, attackKey),
      source: 'ability',
    },
  ];
  if (proficient) {
    attackParts.push({
      label: 'Proficiência',
      value: options.proficiencyBonus,
      source: 'proficiency',
    });
  }
  const activeBonus = grip === 'two' && twoForm ? twoForm.bonus : base.bonus;
  if (activeBonus) {
    attackParts.push({
      label: 'Bônus da arma',
      value: activeBonus,
      source: 'tier',
    });
  }
  if (refine > 0) {
    attackParts.push({ label: 'Refino', value: refine, source: 'refine' });
  }

  const ranged = isRangedWeapon(snapshot);
  const range =
    weapon.range && ranged
      ? rangeWithRefine(weapon.range, refine)
      : weapon.range;

  return {
    damage: grip === 'two' && twoHand ? twoHand : oneHand,
    extras,
    critExtras,
    critMultiplier: base.critMultiplier ?? 2,
    attack: {
      total: attackParts.reduce((sum, p) => sum + p.value, 0),
      parts: attackParts,
      proficient,
      recognized,
      override: decided,
    },
    ability,
    range: range ?? null,
    rangeBase: weapon.range,
    grip,
    versatile: twoHand ? { oneHand, twoHand } : null,
    modes: null,
    mode: null,
    modesKind: null,
    warnings,
    ...(martialDice && ownDice ? { replacedDice: ownDice } : {}),
  };
}

// ─── Ataque desarmado ──────────────────────────────────────────────────────

export type GripChoice = 'auto' | 'one' | 'two';

/**
 * A empunhadura da mão principal: automático = 2 mãos com a secundária livre;
 * 'one' força 1 mão; com a secundária ocupada é sempre 1 mão. Só visualização.
 */
export const resolveGrip = (
  choice: GripChoice,
  offhandEmpty: boolean
): 'one' | 'two' => (offhandEmpty && choice !== 'one' ? 'two' : 'one');

export const UNARMED_DICE = '1d4';

/**
 * O soco de quem não tem arma em nenhuma mão: 1d4 + FOR, acerto FOR +
 * proficiência; com artes marciais, o dado da classe e FOR ou DES. Mesma forma
 * da linha da arma, para a tela tratar igual.
 */
export function computeUnarmedLine(options: {
  mods: AbilityMods;
  proficiencyBonus: number;
  /** An evolution's unarmed die replaces the default one. */
  dice?: string;
  /** Unarmed dice of the class. */
  martialDice?: string;
}): IWeaponLine {
  const { martialDice } = options;
  const ability = martialDice
    ? martialAbility(options.mods)!
    : {
        key: 'str' as ItemAbility,
        label: labelOf('str'),
        mod: modOf(options.mods, 'str'),
        reason: 'fixed' as const,
      };
  const own = options.dice || UNARMED_DICE;
  const dice =
    martialDice && averageOf(martialDice) > averageOf(own) ? martialDice : own;
  const damage = damageLine(dice, 0, ability, 0, 0);
  const attackParts: IPart[] = [
    { label: ability.label, value: ability.mod, source: 'ability' },
    {
      label: 'Proficiência',
      value: options.proficiencyBonus,
      source: 'proficiency',
    },
  ];
  return {
    damage,
    extras: [],
    critExtras: [],
    critMultiplier: 2,
    attack: {
      total: attackParts.reduce((sum, p) => sum + p.value, 0),
      parts: attackParts,
      proficient: true,
      recognized: true,
      override: null,
    },
    ability,
    range: null,
    rangeBase: null,
    grip: 'one',
    versatile: null,
    modes: null,
    mode: null,
    modesKind: null,
    warnings: [],
  };
}
