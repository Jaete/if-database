import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_TEXT } from '@/lib/portalLimits';
import { HEADING, image, itemsOf, longText, text } from './shared';

/** Notícias: da mais nova para a mais antiga. */
const newsSchema: IFormSchema = {
  title: 'Notícias',
  type: 'object',
  required: ['heading', 'items'],
  properties: {
    heading: HEADING,
    items: itemsOf('Notícias', {
      one: 'notícia',
      many: 'notícias',
      feminine: true,
    }),
  },
  $defs: {
    item: {
      type: 'object',
      required: ['title', 'date', 'copy', 'image'],
      properties: {
        title: text('Título', PORTAL_TEXT.title),
        date: text('Data', PORTAL_TEXT.short, {
          'ui:options': { hint: 'Texto de exibição. Ex.: 01/12/2026' },
        }),
        image: image('Imagem', 'square'),
        copy: longText('Texto'),
      },
    },
  },
};

export default newsSchema;
