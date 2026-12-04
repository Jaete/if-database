import type { PortalFeedKey } from '@/db/portal/portal';
import { PORTAL_FEED_LIMITS } from '@/lib/portalFeeds';
import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_TEXT } from '@/lib/portalLimits';

const HINTS = {
  manual:
    'Você escreve cada item; a home mostra só esta lista. Em Automático, ela vira a reserva.',
  auto: 'Os itens vêm do fórum e se renovam sozinhos a cada visita (até 30 s de atraso). Nada do fórum é gravado no portal; os itens manuais ficam como reserva.',
} as const;

/**
 * `source` of a block that can follow the forum: a `oneOf` discriminated by
 * `source.mode`. Manual has no fields of its own; Automático reveals the feed,
 * the quantity, the live list of topics (hide one by id), the optional arts
 * and, for quests, the icon of the rows (kept in step with the block icon by
 * feedSource.syncAutoSymbol, never drawn).
 */
export const sourceOf = (
  feed: PortalFeedKey,
  withSymbol: boolean
): IFormSchema => ({
  title: 'Origem',
  type: 'object',
  required: ['mode'],
  'ui:options': { bare: true },
  properties: {
    mode: {
      title: 'Origem dos itens',
      type: 'string',
      enum: ['manual', 'auto'],
    },
  },
  oneOf: [
    {
      title: 'Manual',
      properties: {
        mode: { const: 'manual', 'ui:options': { hint: HINTS.manual } },
      },
    },
    {
      title: 'Automático',
      required: ['feed', 'limit', 'exclude'],
      properties: {
        mode: { const: 'auto', 'ui:options': { hint: HINTS.auto } },
        feed: {
          title: 'Fonte',
          type: 'string',
          enum: [feed],
          default: feed,
          readOnly: true,
          'ui:widget': 'feed-source',
          'ui:options': { half: true },
        },
        limit: {
          title: 'Quantidade',
          type: 'integer',
          minimum: PORTAL_FEED_LIMITS.limit.min,
          maximum: PORTAL_FEED_LIMITS.limit.max,
          default: PORTAL_FEED_LIMITS.limit.default,
          'ui:widget': 'feed-limit',
          'ui:options': { half: true },
        },
        exclude: {
          title: 'Agora no fórum',
          type: 'array',
          items: { type: 'integer' },
          maxItems: PORTAL_FEED_LIMITS.exclude.max,
          default: [],
          'ui:widget': 'forum-preview',
        },
        images: {
          title: 'Artes',
          description: 'Opcional — o fórum não fornece imagens',
          type: 'array',
          items: { type: 'string' },
          maxItems: PORTAL_FEED_LIMITS.images.max,
          default: [],
          'ui:widget': 'feed-arts',
          'ui:collapsed': true,
        },
        ...(withSymbol && {
          symbol: {
            title: 'Ícone das linhas',
            type: 'string',
            maxLength: PORTAL_TEXT.short,
            'ui:widget': 'hidden',
          } satisfies IFormSchema,
        }),
      },
    },
  ],
});

/** Block-level condition: the block follows the forum. */
export const WHEN_AUTO: IFormSchema = {
  properties: { source: { properties: { mode: { const: 'auto' } } } },
};
