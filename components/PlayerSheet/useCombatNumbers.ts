'use client';

import { useState } from 'react';
import type { ItemSlot } from '@/db/items/item.d';
import type { IPublicPlayer } from '@/db/players/publicFields';
import {
  computeArmorClass,
  computeUnarmedLine,
  computeWeaponLine,
  isLegacyShield,
  isOffhandEmpty,
  resolveGrip,
  type AbilityMods,
  type GripChoice,
  type IAcAdjustment,
  type IArmorClass,
  type IWeaponLine,
  type WeaponOverrides,
} from '@/lib/combatMath';
import { copyTitle, readSlot, type ISlotCopy } from '@/lib/sheetItems';
import { modifierOf, type AttributeKey } from '@/lib/stats';
import { useEditing } from './EditingContext';
import { useLevelUp } from './LevelUpContext';
import { useEquipmentDraft } from './useEquipmentDraft';

const ATTRIBUTES: AttributeKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

const isAdjustment = (v: unknown): v is IAcAdjustment =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as IAcAdjustment).value === 'number' &&
  typeof (v as IAcAdjustment).reason === 'string';

/** Uma mão: a arma que nela está (ou `null`), com a conta feita. */
export interface IHandLine {
  copy: ISlotCopy;
  line: IWeaponLine;
}

/**
 * Os números de combate da ficha como o rascunho os vê: a CA calculada e a
 * linha de cada mão. Lê o equipamento, os atributos, as proficiências e o que a
 * staff pôs na conta (`combat.*`), e chama as funções puras de
 * `lib/combatMath.ts`. Nada daqui é gravado: o resultado é derivado, e só os
 * ajustes, a CA fixada, a confirmação e a decisão de proficiência entram no
 * rascunho. O modo de empunhar (1 mão / 2 mãos) é só de visualização: começa no automático
 * (2 mãos com a secundária livre) e o jogador pode forçar 1 mão; nada é gravado.
 */
export const useCombatNumbers = (player: IPublicPlayer) => {
  const { value, list, read, setField } = useEditing();
  const { access } = useLevelUp();
  const { slots } = useEquipmentDraft();
  // A escolha vale só para a arma em que foi feita (por itemId); outra arma na
  // mão principal volta ao automático.
  const [gripPick, setGripPick] = useState<{
    itemId: string;
    choice: GripChoice;
  } | null>(null);
  // Modo de ataque ativo por espaço (só de visualização, não gravado).
  const [modePick, setModePick] = useState<{
    hand: { itemId: string; key: string } | null;
    offhand: { itemId: string; key: string } | null;
  }>({ hand: null, offhand: null });

  const mods: AbilityMods = {};
  for (const key of ATTRIBUTES) {
    const mod = value(`playerStats.${key}.modifier`);
    const flat = value(`stats.${key}`);
    mods[key] =
      typeof mod === 'number'
        ? mod
        : typeof flat === 'number'
          ? modifierOf(flat)
          : 0;
  }

  const proficiencyBonus = Number(value('proficiencyBonus')) || 0;
  const level = Number(player.level) || 1;
  const weaponText = list('proficiencies.weapons');
  const weaponOverrides = (read<WeaponOverrides>(
    'proficiencies.weaponOverrides'
  ) ?? {}) as WeaponOverrides;

  const storedAdjustments = read<unknown>('combat.acAdjustments');
  const adjustments = Array.isArray(storedAdjustments)
    ? storedAdjustments.filter(isAdjustment)
    : [];
  const storedOverride = read<unknown>('combat.acOverride');
  const override = isAdjustment(storedOverride) ? storedOverride : null;
  const acked = read<unknown>('combat.acLegacyAck') === true;
  const typedRaw = value('combat.ac.value');
  const typed =
    typedRaw === undefined ||
    typedRaw === '' ||
    !Number.isFinite(Number(typedRaw))
      ? undefined
      : Number(typedRaw);

  const compute = (
    withAdjustments: IAcAdjustment[],
    withOverride: IAcAdjustment | null
  ): IArmorClass => {
    const input = {
      slots,
      mods,
      level,
      classRules: player.acRules ?? [],
      unarmored: player.classSheet?.combat?.unarmored,
      legacyAc: typed,
    };
    try {
      return computeArmorClass({
        ...input,
        adjustments: withAdjustments,
        override: withOverride,
      });
    } catch {
      // Um valor fora dos limites (dado antigo, rascunho incompleto) não pode
      // derrubar a ficha: a conta segue só com o equipamento.
      return computeArmorClass(input);
    }
  };

  const ac = compute(adjustments, override);

  // "A ficha dizia N": a CA digitada antes do cálculo, enquanto ninguém
  // decidiu nada. Some com a confirmação, com um ajuste ou com a CA fixada.
  const staleTyped =
    ac.mode === 'computed' &&
    typed !== undefined &&
    typed !== ac.total &&
    !acked &&
    adjustments.length === 0
      ? typed
      : null;

  const offhandEmpty = isOffhandEmpty(slots);
  const handRead = readSlot(slots.hand);
  const offhandRead = readSlot(slots.offhand);
  // O espaço de armadura ou escudo que ainda é texto da ficha antiga.
  const legacySlot: ItemSlot | null =
    readSlot(slots.torso).kind === 'legacy'
      ? 'torso'
      : offhandRead.kind === 'legacy' && isLegacyShield(offhandRead.name)
        ? 'offhand'
        : null;
  // Quem ocupa a mão secundária (escudo, arma ou texto antigo), para dizer por
  // que as duas mãos estão travadas.
  const offhandName =
    offhandRead.kind === 'copy'
      ? copyTitle(offhandRead.copy)
      : offhandRead.kind === 'legacy'
        ? offhandRead.name
        : null;
  const handItemId = handRead.kind === 'copy' ? handRead.copy.itemId : null;
  const gripChoice: GripChoice =
    gripPick && gripPick.itemId === handItemId ? gripPick.choice : 'auto';
  const grip = resolveGrip(gripChoice, offhandEmpty);

  const martialArts = player.classSheet?.combat?.martialArts;

  const lineOf = (
    slot: 'hand' | 'offhand',
    options: { grip: 'one' | 'two'; offhandEmpty: boolean }
  ): IHandLine | null => {
    const read = readSlot(slots[slot]);
    if (read.kind !== 'copy') return null;
    const slotMod = modePick[slot];
    const mode = slotMod?.itemId === read.copy.itemId ? slotMod.key : undefined;
    const line = computeWeaponLine(read.copy, {
      mods,
      proficiencyBonus,
      weaponProficiencies: weaponText,
      weaponOverrides,
      weaponGrants: player.classSheet?.proficiencies?.flatMap(
        (g) => g.weapons ?? []
      ),
      martialArts,
      mode,
      ...options,
    });
    return line ? { copy: read.copy, line } : null;
  };

  const hand = lineOf('hand', { grip, offhandEmpty });
  // Uma arma na mão secundária ataca como está: sem Versátil em duas mãos.
  const offhand = lineOf('offhand', { grip: 'one', offhandEmpty: false });
  // A martial artist keeps the unarmed line with a weapon in hand.
  const unarmed =
    martialArts || (!hand && !offhand)
      ? computeUnarmedLine({
          mods,
          proficiencyBonus,
          dice: player.evolution?.unarmedDice,
          martialDice: martialArts?.dice,
        })
      : null;

  /** Os espaços que entram na CA (a placa e a zona do boneco ficam douradas). */
  const countedSlots = new Set(
    ac.mode === 'computed'
      ? ac.groups.flatMap((g) => (g.slot ? [g.slot] : []))
      : []
  );

  return {
    ac,
    typedAc: typed,
    staleTyped,
    adjustments,
    override,
    isStaff: access.isStaff,
    countedSlots,
    mods,
    proficiencyBonus,
    weaponText,
    weaponOverrides,
    hand,
    offhand,
    unarmed,
    grip,
    offhandEmpty,
    offhandName,
    legacySlot,
    handLegacyName: handRead.kind === 'legacy' ? handRead.name : null,
    setTwoHands: (two: boolean) => {
      if (handItemId) {
        setGripPick({ itemId: handItemId, choice: two ? 'two' : 'one' });
      }
    },
    /** Troca o modo de ataque ativo de um espaço (visualização apenas). */
    setMode: (slot: 'hand' | 'offhand', key: string) => {
      const slotRead = readSlot(slots[slot]);
      if (slotRead.kind !== 'copy') return;
      setModePick((prev) => ({
        ...prev,
        [slot]: { itemId: slotRead.copy.itemId, key },
      }));
    },
    /** A conta com ajustes e CA fixada ainda não aplicados (a prévia do editor). */
    previewAc: compute,
    /** Grava os ajustes e a CA fixada no rascunho. */
    setAcAdjustments: (next: IAcAdjustment[], fixed: IAcAdjustment | null) => {
      const hadList = Array.isArray(read('combat.acAdjustments'));
      setField(
        'combat.acAdjustments',
        next.length === 0 && !hadList ? undefined : next
      );
      setField('combat.acOverride', fixed);
    },
    /** "Usar o cálculo": a staff aceita o número calculado no lugar do antigo. */
    confirmCalculated: () => setField('combat.acLegacyAck', true),
    /** A decisão da staff para uma categoria de arma; `null` a desfaz. */
    setWeaponOverride: (categoryKey: string, decision: boolean | null) => {
      const next = { ...weaponOverrides };
      if (decision === null) delete next[categoryKey];
      else next[categoryKey] = decision;
      setField(
        'proficiencies.weaponOverrides',
        Object.keys(next).length === 0 &&
          read('proficiencies.weaponOverrides') === undefined
          ? undefined
          : next
      );
    },
  };
};

export type ICombatNumbers = ReturnType<typeof useCombatNumbers>;
