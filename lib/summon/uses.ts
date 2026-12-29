/** Where a species is used: one registration, one or both categories. Pure. */
import type { ISummon, TUse } from '../../db/summons/summon';

export const usesOf = ({
  categories,
}: {
  categories?: ISummon['categories'] | null;
}): TUse[] => (categories?.length ? categories : ['summon']);

/** pt-BR name of the catalog of each use. */
export const USE_LABELS: Record<TUse, string> = {
  summon: 'Invocações',
  animal: 'Animais e Companheiros',
};
