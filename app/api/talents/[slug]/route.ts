import TalentModel from '@/db/talents/talents';
import type ITalentDoc from '@/db/talents/talent.d';
import { createEntityService } from '@/services/createEntityService';
import { createSlugHandlers } from '@/app/api/_entity/handlers';
import { CompendiumError, checkedBody } from '@/services/compendium.service';

const service = createEntityService<ITalentDoc>(TalentModel);

const handlers = createSlugHandlers({
  service,
  notFoundLabel: 'Talento não encontrado',
  createErrorLabel: 'Falha ao criar talento',
  // Sem `redact`, qualquer um leria um rascunho pelo slug.
  redact: (doc, isStaff) =>
    isStaff || (doc.status !== 'draft' && doc.status !== 'archived')
      ? doc
      : null,
  update: async (slug, body) =>
    service.update(slug, await checkedBody('talents', body)),
  clientError: (error) =>
    error instanceof CompendiumError ? error.message : null,
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
