import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_TEXT } from '@/lib/portalLimits';
import { image, itemsOf, longText, symbol, text } from './shared';

/** Guia do jogador: os passos ao lado do hero. */
const stepsSchema: IFormSchema = {
  title: 'Guia do jogador',
  type: 'object',
  required: ['title', 'label', 'items'],
  properties: {
    title: {
      ...text('Título acima do guia', PORTAL_TEXT.title),
      'ui:options': { half: true },
    },
    label: {
      ...text('Rótulo dos passos', PORTAL_TEXT.label),
      'ui:options': { half: true },
    },
    items: itemsOf('Passos', { one: 'passo', many: 'passos' }),
  },
  $defs: {
    item: {
      type: 'object',
      required: ['title', 'symbol', 'subtitle', 'copy', 'image', 'action'],
      properties: {
        title: text('Título', PORTAL_TEXT.title),
        symbol: symbol(),
        subtitle: text('Subtítulo', PORTAL_TEXT.subtitle),
        copy: longText('Texto do diálogo'),
        image: image('Imagem do card', 'portrait'),
        focusY: {
          title: 'Enquadramento vertical',
          type: 'integer',
          minimum: 0,
          maximum: 100,
          'ui:widget': 'focus',
          'ui:options': { imageOf: 'image' },
        },
        action: {
          title: 'Botão do card',
          type: 'object',
          required: ['label', 'href'],
          properties: {
            label: text('Texto do botão', PORTAL_TEXT.label),
            href: {
              title: 'Link do botão',
              type: 'string',
              'ui:widget': 'link',
            },
          },
        },
      },
    },
  },
};

export default stepsSchema;
