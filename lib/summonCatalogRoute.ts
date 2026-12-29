/** Options of the species routes for the shared REST handlers. */
import { redactSummon } from '@/db/summons/redact';
import type { ISummonView, TUse } from '@/db/summons/summon';
import {
  createSummon,
  removeSummon,
  speciesEntityService,
  SummonError,
  updateSummon,
} from '@/services/summon.service';

/** One collection, one service: `use` is the catalog the route serves. */
const speciesRouteOptions = (use: TUse) => {
  const service = speciesEntityService(use);
  return {
    service,
    notFoundLabel: 'Espécie não encontrada',
    createErrorLabel: 'Falha ao criar espécie',
    create: (body: Record<string, unknown>) => createSummon(body, use),
    update: (slug: string, body: Record<string, unknown>) =>
      updateSummon(slug, body, use),
    remove: (slug: string) =>
      removeSummon(slug, use) as ReturnType<typeof service.remove>,
    clientError: (error: unknown) =>
      error instanceof SummonError
        ? { error: error.message, errors: error.errors }
        : null,
    redact: (doc: Record<string, unknown>, isStaff: boolean) =>
      redactSummon(doc as unknown as ISummonView, isStaff),
  };
};

export const summonRouteOptions = speciesRouteOptions('summon');
export const animalRouteOptions = speciesRouteOptions('animal');
