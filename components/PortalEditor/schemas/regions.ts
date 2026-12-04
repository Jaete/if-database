import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_TEXT, PORTAL_TONES } from '@/lib/portalLimits';
import { image, itemsOf, longText, symbol, text } from './shared';

/** Regiões: os cards de "Destaques do mundo". */
const regionsSchema: IFormSchema = {
  title: 'Regiões',
  type: 'object',
  required: ['title', 'label', 'items'],
  properties: {
    title: {
      ...text('Título acima das regiões', PORTAL_TEXT.title),
      'ui:options': { half: true },
    },
    label: {
      ...text('Rótulo das regiões', PORTAL_TEXT.label),
      'ui:options': { half: true },
    },
    items: itemsOf('Regiões', {
      one: 'região',
      many: 'regiões',
      feminine: true,
    }),
  },
  $defs: {
    item: {
      type: 'object',
      required: ['title', 'symbol', 'subtitle', 'copy', 'image', 'tone'],
      properties: {
        title: text('Nome', PORTAL_TEXT.title),
        symbol: symbol(),
        subtitle: text('Subtítulo', PORTAL_TEXT.subtitle),
        copy: longText('Texto do diálogo'),
        image: image('Imagem', 'portrait'),
        tone: {
          title: 'Tom do card',
          type: 'string',
          enum: PORTAL_TONES,
          'ui:widget': 'tone',
        },
      },
    },
  },
};

export default regionsSchema;
