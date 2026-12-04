import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_TEXT } from '@/lib/portalLimits';
import { HEADING, image, itemsOf, longText, symbol, text } from './shared';

/** Aventuras: o mural em destaque. */
const questsSchema: IFormSchema = {
  title: 'Aventuras',
  type: 'object',
  required: ['heading', 'items'],
  properties: {
    heading: HEADING,
    items: itemsOf('Aventuras', {
      one: 'aventura',
      many: 'aventuras',
      feminine: true,
    }),
  },
  $defs: {
    item: {
      type: 'object',
      required: ['title', 'symbol', 'status', 'preview', 'copy', 'image'],
      properties: {
        title: text('Título', PORTAL_TEXT.title),
        symbol: symbol(),
        status: text('Situação', PORTAL_TEXT.status, {
          'ui:options': {
            hint: 'Região · situação. Ex.: Luvret · Vagas abertas',
          },
        }),
        preview: text('Resumo na lista', PORTAL_TEXT.preview),
        copy: longText('Texto do diálogo'),
        image: image('Imagem', 'square'),
      },
    },
  },
};

export default questsSchema;
