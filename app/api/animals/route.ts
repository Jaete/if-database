import { createCollectionHandlers } from '@/app/api/_entity/handlers';
import { animalRouteOptions } from '@/lib/summonCatalogRoute';

const handlers = createCollectionHandlers(animalRouteOptions);

export const GET = handlers.GET;
export const POST = handlers.POST;
