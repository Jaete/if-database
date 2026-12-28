'use client';

import type { ICitizenAbility } from '@/db/citizens/citizen.d';
import type { IPublicPlayer } from '@/db/players/publicFields';
import { speedInArmor, wornArmorWeight } from '@/lib/speedConditions';
import { useEquipmentDraft } from './useEquipmentDraft';

/** The speed in the armor of the draft, and why it changed. */
export const useSpeed = (
  player: IPublicPlayer,
  abilities: ICitizenAbility[]
) => {
  const { slots } = useEquipmentDraft();
  return speedInArmor(
    player.combat?.speed ?? {},
    abilities.map(({ name = '', description }) => ({ name, description })),
    wornArmorWeight(slots)
  );
};
