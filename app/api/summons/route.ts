import { createCollectionHandlers } from '@/app/api/_entity/handlers';
import { summonRouteOptions } from '@/lib/summonCatalogRoute';

const handlers = createCollectionHandlers(summonRouteOptions);

export const GET = handlers.GET;
export const POST = handlers.POST;
