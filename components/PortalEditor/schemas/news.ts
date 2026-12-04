import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_TEXT } from '@/lib/portalLimits';
import { HEADING, image, itemsOf, longText, text } from './shared';
import { WHEN_AUTO, sourceOf } from './source';

const NOUN = { one: 'notícia', many: 'notícias', feminine: true } as const;

/** Notícias: da mais nova para a mais antiga, à mão ou do fórum. */
const newsSchema: IFormSchema = {
  title: 'Notícias',
  type: 'object',
  required: ['heading', 'source', 'items'],
  properties: {
    heading: HEADING,
    source: sourceOf('noticias', false),
  },
  if: WHEN_AUTO,
  then: {
    properties: {
      items: itemsOf(
        'Itens de reserva',
        NOUN,
        'Usados se o fórum falhar ou não trouxer nada. Mínimo 1.',
        true
      ),
    },
  },
  else: { properties: { items: itemsOf('Notícias', NOUN) } },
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
