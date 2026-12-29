import TalentModel from '@/db/talents/talents';
import type ITalentDoc from '@/db/talents/talent.d';
import { createEntityService } from '@/services/createEntityService';
import { createCollectionHandlers } from '@/app/api/_entity/handlers';
import {
  CompendiumError,
  checkedBody,
  listTalents,
} from '@/services/compendium.service';
import { getAuthorizedSession } from '@/services/auth.service';
import { connectDB } from '@/lib/db';
import { canEditCatalog } from '@/lib/roles';
import { NextResponse } from 'next/server';

// O service é montado aqui, e não importado do service da entidade, porque
// aquele módulo é 'use server': exportar dele um objeto com funções faria o
// Next tratá-lo como server action e falhar ao serializar.
const service = createEntityService<ITalentDoc>(TalentModel);

const handlers = createCollectionHandlers({
  service,
  notFoundLabel: 'Talento não encontrado',
  createErrorLabel: 'Falha ao criar talento',
  create: async (body) =>
    service.create(
      (await checkedBody('talents', body)) as unknown as ITalentDoc
    ),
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
    return NextResponse.json(await listTalents(all));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export const POST = handlers.POST;
