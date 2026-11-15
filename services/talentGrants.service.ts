import type { ITalentGrantDoc } from '../db/talentGrants/talentGrant.d';
import TalentGrantModel from '../db/talentGrants/talentGrants';
import type { ITalentGrant } from '../lib/talentGrants';

/**
 * As definições de concessão que valem para uma ficha: as da classe dela, as
 * dos talentos gerais e as das raças. Uma consulta, pelo índice, com só os
 * campos que a leitura precisa.
 *
 * Sem 'use server': é interno do servidor (a leitura da ficha o chama).
 */
export type GrantDefinition = Pick<
  ITalentGrantDoc,
  'ref' | 'classSlug' | 'sourceKind' | 'sourceName' | 'sourceLevel'
> & { grants: ITalentGrant[]; sourceText?: string };

const PROJECTION =
  'ref classSlug sourceKind sourceName sourceLevel grants sourceText -_id';

export interface IGrantScope {
  classSlug?: string;
  /** As chaves dos talentos da ficha (`general:<chave>`). */
  talentKeys?: readonly string[];
  /** As refs `race:…` que a raça da ficha pode usar. */
  raceRefs?: readonly string[];
}

/**
 * Só as definições que a ficha pode usar: as da classe dela, as dos talentos
 * que ela tem (`general:<chave>`) e as da raça. Cada cláusula cai num índice
 * (`classSlug` ou `ref`), então a leitura não varre a coleção.
 */
export async function loadGrantsForSheet(
  scope: IGrantScope
): Promise<GrantDefinition[]> {
  const or: Record<string, unknown>[] = [];
  if (scope.classSlug) or.push({ classSlug: scope.classSlug });
  const refs = [
    ...new Set([
      ...(scope.talentKeys ?? []).map((k) => `general:${k.split('~')[0]}`),
      ...(scope.raceRefs ?? []),
    ]),
  ];
  if (refs.length > 0) or.push({ ref: { $in: refs } });
  if (or.length === 0) return [];
  return TalentGrantModel.find(or.length === 1 ? or[0] : { $or: or })
    .select(PROJECTION)
    .lean<GrantDefinition[]>();
}
