import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_TEXT, PORTAL_TONES } from '@/lib/portalLimits';
import { HEADING, image, itemsOf, longText, symbol, text } from './shared';

/** Personagens: os em foco, escolhidos à mão. */
const charactersSchema: IFormSchema = {
  title: 'Personagens',
  type: 'object',
  required: ['heading', 'label', 'items'],
  properties: {
    heading: HEADING,
    label: text('Rótulo dos personagens', PORTAL_TEXT.label),
    items: itemsOf(
      'Personagens',
      { one: 'personagem', many: 'personagens' },
      'Por enquanto, a lista é manual. No futuro, os personagens poderão vir sozinhos das fichas dos jogadores.'
    ),
  },
  $defs: {
    item: {
      type: 'object',
      required: ['title', 'symbol', 'role', 'copy', 'image'],
      properties: {
        title: text('Nome', PORTAL_TEXT.title),
        symbol: symbol(),
        role: text('Papel', PORTAL_TEXT.subtitle),
        copy: longText('Texto do diálogo'),
        image: image('Retrato', 'portrait'),
        tone: {
          title: 'Tom do card',
          type: 'string',
          enum: PORTAL_TONES,
          'ui:widget': 'tone',
          'ui:options': { auto: true },
        },
      },
    },
  },
};

export default charactersSchema;
