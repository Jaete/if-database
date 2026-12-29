import { createSlugHandlers } from '@/app/api/_entity/handlers';
import { summonRouteOptions } from '@/lib/summonCatalogRoute';

const handlers = createSlugHandlers(summonRouteOptions);

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
