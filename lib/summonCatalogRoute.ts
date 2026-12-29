/** Options of the species routes for the shared REST handlers. */
import { redactSummon } from '@/db/summons/redact';
import type { ISummonView } from '@/db/summons/summon';
import {
  createSummon,
  removeSummon,
  summonEntityService,
  SummonError,
  updateSummon,
} from '@/services/summon.service';

export const summonRouteOptions = {
  service: summonEntityService,
  notFoundLabel: 'Espécie não encontrada',
  createErrorLabel: 'Falha ao criar espécie',
  create: (body: Record<string, unknown>) => createSummon(body),
  update: (slug: string, body: Record<string, unknown>) =>
    updateSummon(slug, body),
  remove: (slug: string) =>
    removeSummon(slug) as ReturnType<typeof summonEntityService.remove>,
  clientError: (error: unknown) =>
    error instanceof SummonError
      ? { error: error.message, errors: error.errors }
      : null,
  redact: (doc: Record<string, unknown>, isStaff: boolean) =>
    redactSummon(doc as unknown as ISummonView, isStaff),
};
