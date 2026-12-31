import CharacterClassModel from '@/db/classes/classes';
import type ICharacterClass from '@/db/classes/class.d';
import { publicClass } from '@/lib/classView/visibility';
import { normalizeClassBody } from '@/lib/gameText/classBody';
import { createEntityService } from '@/services/createEntityService';
import { createSlugHandlers } from '@/app/api/_entity/handlers';

const service = createEntityService<ICharacterClass>(CharacterClassModel);

const handlers = createSlugHandlers({
  service,
  update: (slug, body) => service.update(slug, normalizeClassBody(body)),
  notFoundLabel: 'Classe não encontrada',
  createErrorLabel: 'Falha ao criar classe',
  // Classe da edição 2 incompleta só a staff vê.
  redact: publicClass,
  // A 2.0 class is edited on its own screen: writing its card fields here would
  // leave the kit behind.
  validate: async (_body, { slug }) =>
    (await CharacterClassModel.exists({ slug, edition: 2 }))
      ? 'Classe 2.0: edite na tela da classe.'
      : null,
});

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
