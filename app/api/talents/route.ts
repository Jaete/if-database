import TalentModel from '@/db/talents/talents';
import type ITalentDoc from '@/db/talents/talent.d';
import { createEntityService } from '@/services/createEntityService';
import { getAllTalents } from '@/services/talent.service';
import { createCollectionHandlers } from '@/app/api/_entity/handlers';

// O service é montado aqui, e não importado de `talent.service.ts`, porque
// aquele módulo é 'use server': exportar dele um objeto com funções faria o
// Next tratá-lo como server action e falhar ao serializar.
//
// A lista pública é o catálogo geral: os talentos de classe (`classSlug`)
// aparecem só na ficha da classe, então o GET usa `getAllTalents`, que os
// deixa de fora (a página `/talents` e o recarregamento depois de salvar leem
// a mesma lista).
const entityService = createEntityService<ITalentDoc>(TalentModel);
const handlers = createCollectionHandlers({
  service: { ...entityService, getAll: () => getAllTalents() },
  notFoundLabel: 'Talento não encontrado',
  createErrorLabel: 'Falha ao criar talento',
});

export const GET = handlers.GET;
export const POST = handlers.POST;
