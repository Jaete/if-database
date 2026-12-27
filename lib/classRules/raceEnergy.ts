/** Races the codex says have no usable Chi (Tarutaru, "Restrição ao Chi"). */

import type { IKitPower } from '../../db/classDrafts/classKit.d';

const NO_CHI =
  /n[ãa]o possu(?:i|em) (?:uma )?reserva utiliz[áa]vel de chi|total de (?:pontos de chi \()?pc\)? [ée] 0\b/i;

interface ITraits {
  traits?: readonly { description?: string }[];
}

export interface IRaceEnergySource extends ITraits {
  subraces?: readonly (ITraits & { slug?: string })[];
}

export const raceLacksChi = (
  race: IRaceEnergySource | null | undefined,
  subrace?: string
): boolean =>
  [
    ...(race?.traits ?? []),
    ...(race?.subraces?.find((s) => s.slug === subrace)?.traits ?? []),
  ].some((t) => NO_CHI.test(t.description ?? ''));

/** A technique that cannot be used without paying PC. */
export const needsChi = (power: Pick<IKitPower, 'costs'>): boolean =>
  power.costs.some(
    (c) => /^(pc|chi)$/i.test(c.resource ?? '') && c.amount !== 0
  );

/** The class as a sheet of that race has it: no Chi die, so no reserve. */
export const withoutChiDie = <T extends { energyDie?: string }>(kit: T): T => ({
  ...kit,
  energyDie: undefined,
});
