import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_TEXT } from '@/lib/portalLimits';
import { HEADING, itemsOf, longText, symbol, text } from './shared';

const count = (title: string): IFormSchema => ({
  title,
  type: 'integer',
  minimum: 0,
  maximum: 1_000_000_000,
  'ui:widget': 'number',
  'ui:options': { half: true },
});

/** Postagens: as últimas do fórum, digitadas à mão. */
const topicsSchema: IFormSchema = {
  title: 'Postagens',
  type: 'object',
  required: ['heading', 'items'],
  properties: {
    heading: HEADING,
    items: itemsOf(
      'Postagens',
      { one: 'postagem', many: 'postagens', feminine: true },
      'Por enquanto, as postagens são digitadas. No futuro, poderão vir sozinhas do fórum.'
    ),
  },
  $defs: {
    item: {
      type: 'object',
      required: [
        'title',
        'icon',
        'author',
        'label',
        'category',
        'copy',
        'replies',
        'views',
        'lastPoster',
        'lastWhen',
      ],
      properties: {
        title: text('Título do tópico', PORTAL_TEXT.title),
        icon: symbol('Ícone'),
        author: text('Autor', PORTAL_TEXT.short * 2),
        label: text('Rótulo na lista', PORTAL_TEXT.label, {
          'ui:options': { hint: 'Ex.: On RPG' },
        }),
        category: text('Categoria no diálogo', PORTAL_TEXT.label, {
          'ui:options': { hint: 'Ex.: Em jogo' },
        }),
        copy: longText('Resumo'),
        replies: count('Respostas'),
        views: count('Visualizações'),
        lastPoster: text('Última resposta de', PORTAL_TEXT.short * 2),
        lastWhen: text('Quando', PORTAL_TEXT.short, {
          'ui:options': { hint: 'Texto livre. Ex.: há 12 min' },
        }),
      },
    },
  },
};

export default topicsSchema;
