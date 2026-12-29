import { createSlugHandlers } from '@/app/api/_entity/handlers';
import { animalRouteOptions } from '@/lib/summonCatalogRoute';

const handlers = createSlugHandlers(animalRouteOptions);

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
