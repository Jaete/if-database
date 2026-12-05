import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_FEED_LIMITS } from '@/lib/portalFeeds';
import { PORTAL_SPOTLIGHT, PORTAL_TEXT } from '@/lib/portalLimits';
import { image, text } from './shared';

// Hidden parts keep what was written (the validator accepts empty texts there).
const KEEP = { whenHidden: 'keep' } as const;

const SHORTCUTS: IFormSchema = {
  title: 'Atalhos',
  description: 'Botões com links fixos do fórum, abaixo da lista de mensagens.',
  type: 'array',
  items: { type: 'string', enum: ['mine', 'unanswered'] },
  'ui:widget': 'shortcuts',
  'ui:options': KEEP,
};

/** A part's own switch: on reveals its fields, off keeps them stored. */
const showOf = (title: string, description: string): IFormSchema => ({
  title,
  description,
  type: 'boolean',
});

/** Mesa da trama: a trama, as últimas mensagens do fórum e os anúncios. */
const spotlightSchema: IFormSchema = {
  title: 'Mesa da trama',
  type: 'object',
  required: ['plot', 'recent', 'ads', 'items'],
  properties: {
    plot: {
      title: 'Trama',
      type: 'object',
      required: ['show'],
      'ui:options': { bare: true },
      properties: {
        show: showOf(
          'Mostrar a trama',
          'O texto da campanha em curso, com título e arte.'
        ),
      },
      dependencies: {
        show: {
          oneOf: [
            {
              title: 'Com a trama',
              required: ['label', 'title', 'text'],
              properties: {
                show: { const: true },
                label: {
                  ...text('Rótulo', PORTAL_TEXT.label),
                  'ui:options': { half: true, ...KEEP },
                },
                title: {
                  ...text('Título', PORTAL_TEXT.title),
                  'ui:options': { half: true, ...KEEP },
                },
                text: {
                  ...text('Texto', PORTAL_TEXT.plot, {
                    'ui:widget': 'textarea',
                  }),
                  'ui:options': {
                    rows: 8,
                    hint: 'Separe os parágrafos com uma linha em branco.',
                    ...KEEP,
                  },
                },
                tagline: {
                  ...text('Chamada final', PORTAL_TEXT.heroLine),
                  'ui:options': {
                    hint: 'Opcional. Aparece em destaque depois do texto.',
                    ...KEEP,
                  },
                },
                image: {
                  ...image('Arte da trama', 'wide'),
                  'ui:options': { aspect: 'wide', ...KEEP },
                },
              },
            },
            { title: 'Sem a trama', properties: { show: { const: false } } },
          ],
        },
      },
    },
    recent: {
      title: 'Últimas mensagens',
      type: 'object',
      required: ['show'],
      'ui:options': { bare: true },
      properties: {
        show: showOf(
          'Mostrar as últimas mensagens',
          'Os tópicos mais recentes do fórum; se renovam sozinhos a cada visita.'
        ),
      },
      dependencies: {
        show: {
          oneOf: [
            {
              title: 'Com mensagens',
              required: ['label', 'feed', 'limit', 'exclude'],
              properties: {
                show: { const: true },
                label: {
                  ...text('Rótulo', PORTAL_TEXT.label),
                  'ui:options': { half: true, ...KEEP },
                },
                feed: {
                  title: 'Fonte',
                  type: 'string',
                  enum: ['recentes'],
                  default: 'recentes',
                  readOnly: true,
                  'ui:widget': 'feed-source',
                  'ui:options': { half: true, ...KEEP },
                },
                limit: {
                  title: 'Quantidade',
                  type: 'integer',
                  minimum: PORTAL_FEED_LIMITS.limit.min,
                  maximum: PORTAL_FEED_LIMITS.limit.max,
                  default: PORTAL_SPOTLIGHT.recentDefault,
                  'ui:widget': 'feed-limit',
                  'ui:options': { half: true, ...KEEP },
                },
                pairLimit: {
                  title: 'Quantidade em linha dupla',
                  type: 'integer',
                  minimum: PORTAL_FEED_LIMITS.limit.min,
                  maximum: PORTAL_FEED_LIMITS.limit.max,
                  default: PORTAL_SPOTLIGHT.pairDefault,
                  'ui:widget': 'spotlight-pair-limit',
                  'ui:options': { half: true, ...KEEP },
                },
                shortcuts: SHORTCUTS,
                exclude: {
                  title: 'Agora no fórum',
                  type: 'array',
                  items: { type: 'integer' },
                  maxItems: PORTAL_FEED_LIMITS.exclude.max,
                  default: [],
                  'ui:widget': 'forum-preview',
                  'ui:options': KEEP,
                },
              },
            },
            {
              title: 'Sem mensagens',
              properties: { show: { const: false } },
            },
          ],
        },
      },
    },
    ads: {
      title: 'Anúncios',
      type: 'object',
      required: ['show'],
      'ui:options': { bare: true },
      properties: {
        show: showOf(
          'Mostrar os anúncios',
          'Um carrossel de pôsteres; precisa de ao menos um slide.'
        ),
      },
      dependencies: {
        show: {
          oneOf: [
            {
              title: 'Com anúncios',
              required: ['label', 'autoplay'],
              properties: {
                show: { const: true },
                label: {
                  ...text('Rótulo', PORTAL_TEXT.label),
                  'ui:options': { half: true, ...KEEP },
                },
                autoplay: {
                  title: 'Troca automática',
                  description:
                    'Passa de um anúncio para o outro sozinho; quem prefere pode pausar.',
                  type: 'boolean',
                  'ui:options': KEEP,
                },
              },
            },
            { title: 'Sem anúncios', properties: { show: { const: false } } },
          ],
        },
      },
    },
    items: {
      title: 'Slides dos anúncios',
      description: `Até ${PORTAL_SPOTLIGHT.slides.max}. Cada pôster abre na gaveta; com os anúncios ligados, precisa de ao menos 1.`,
      type: 'array',
      minItems: 0,
      maxItems: PORTAL_SPOTLIGHT.slides.max,
      items: { $ref: '#/$defs/item' },
      'ui:options': { noun: { one: 'slide', many: 'slides' } },
    },
  },
  $defs: {
    item: {
      type: 'object',
      required: ['image'],
      properties: {
        image: image('Pôster', 'portrait'),
        alt: text('Descrição da imagem', PORTAL_TEXT.label, {
          'ui:options': {
            hint: 'Lida por leitores de tela. Deixe em branco se o pôster for só decorativo.',
          },
        }),
        href: {
          title: 'Link do pôster',
          type: 'string',
          'ui:widget': 'link',
          'ui:options': { nullable: true },
        },
      },
    },
  },
};

export default spotlightSchema;
