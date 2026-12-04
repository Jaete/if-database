import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_BLOCK_ITEMS, PORTAL_TEXT } from '@/lib/portalLimits';

/** `title` of the block's own header: what shows above its list on the home. */
export const text = (
  title: string,
  maxLength: number,
  options: Partial<IFormSchema> = {}
): IFormSchema => ({ title, type: 'string', maxLength, ...options });

export const symbol = (title = 'Símbolo'): IFormSchema => ({
  title,
  type: 'string',
  maxLength: PORTAL_TEXT.short,
  'ui:widget': 'symbol',
  'ui:options': { half: true },
});

export const longText = (title: string): IFormSchema =>
  text(title, PORTAL_TEXT.copy, {
    'ui:widget': 'textarea',
  });

export const image = (
  title: string,
  aspect: 'portrait' | 'landscape' | 'square' | 'wide'
): IFormSchema => ({
  title,
  type: 'string',
  'ui:widget': 'image',
  'ui:options': { aspect },
});

/** The header of a list block: title, icon and the optional "Ver todas" button. */
export const HEADING: IFormSchema = {
  title: 'Cabeçalho',
  type: 'object',
  required: ['title', 'icon'],
  'ui:options': { bare: true },
  properties: {
    title: {
      ...text('Título', PORTAL_TEXT.title),
      'ui:options': { half: true },
    },
    icon: symbol('Ícone'),
    seeAll: {
      title: 'Botão “Ver todas”',
      description:
        'Link à direita do título; abre a janela com a lista completa.',
      type: 'boolean',
      // Stored as the button text: off = empty text = no button.
      'ui:options': { presenceOf: 'action' },
    },
  },
  dependencies: {
    seeAll: {
      oneOf: [
        {
          title: 'Com botão',
          required: ['action', 'indexTitle'],
          properties: {
            seeAll: { const: true },
            action: {
              ...text('Texto do botão', PORTAL_TEXT.label, {
                default: 'Ver todas',
              }),
              'ui:options': { half: true, whenHidden: 'empty' },
            },
            indexTitle: {
              ...text('Título da janela', PORTAL_TEXT.title),
              // The validator still wants it: it stays stored while hidden.
              'ui:options': { half: true, whenHidden: 'keep' },
            },
          },
        },
        { title: 'Sem botão', properties: { seeAll: { const: false } } },
      ],
    },
  },
};

/** The list of items of a block, each opening in the drawer. */
export const itemsOf = (
  title: string,
  noun: { one: string; many: string; feminine?: boolean },
  description?: string,
  collapsed?: boolean
): IFormSchema => ({
  title,
  description,
  type: 'array',
  minItems: PORTAL_BLOCK_ITEMS.min,
  maxItems: PORTAL_BLOCK_ITEMS.max,
  items: { $ref: '#/$defs/item' },
  ...(collapsed && { 'ui:collapsed': true }),
  'ui:options': { noun },
});
