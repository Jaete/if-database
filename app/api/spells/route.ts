import SpellModel from '@/db/spells/spells';
import type ISpell from '@/db/spells/spell.d';
import { createEntityService } from '@/services/createEntityService';
import { createCollectionHandlers } from '@/app/api/_entity/handlers';
import {
  CompendiumError,
  checkedBody,
  listSpells,
} from '@/services/compendium.service';
import { getAuthorizedSession } from '@/services/auth.service';
import { connectDB } from '@/lib/db';
import { canEditCatalog } from '@/lib/roles';
import { NextResponse } from 'next/server';

// O service é montado aqui, e não importado do service da entidade, porque
// aquele módulo é 'use server': exportar dele um objeto com funções faria o
// Next tratá-lo como server action e falhar ao serializar.
const service = createEntityService<ISpell>(SpellModel);

const handlers = createCollectionHandlers({
  service,
  notFoundLabel: 'Magia não encontrada',
  createErrorLabel: 'Falha ao criar magia',
  create: async (body) =>
    service.create((await checkedBody('spells', body)) as unknown as ISpell),
  clientError: (error) =>
    error instanceof CompendiumError ? error.message : null,
});

/** Rascunhos e arquivados só para a staff, e só quando pedidos (`?todos`). */
export async function GET(request?: Request) {
  try {
    await connectDB();
    let all = !!request && new URL(request.url).searchParams.has('todos');
    if (all) {
      const session = await getAuthorizedSession();
      all = !!session && canEditCatalog(session.role);
    }
    return NextResponse.json(await listSpells(all));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export const POST = handlers.POST;
