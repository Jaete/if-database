import SpellModel from '@/db/spells/spells';
import type ISpell from '@/db/spells/spell.d';
import { createEntityService } from '@/services/createEntityService';
import { createSlugHandlers } from '@/app/api/_entity/handlers';
import { CompendiumError, checkedBody } from '@/services/compendium.service';

const service = createEntityService<ISpell>(SpellModel);

const handlers = createSlugHandlers({
  service,
  notFoundLabel: 'Magia não encontrada',
  createErrorLabel: 'Falha ao criar magia',
  // Sem `redact`, qualquer um leria um rascunho pelo slug.
  redact: (doc, isStaff) =>
    isStaff || (doc.status !== 'draft' && doc.status !== 'archived')
      ? doc
      : null,
  update: async (slug, body) =>
    service.update(slug, await checkedBody('spells', body)),
  clientError: (error) =>
    error instanceof CompendiumError ? error.message : null,
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
