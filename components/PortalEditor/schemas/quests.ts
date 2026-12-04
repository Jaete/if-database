import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_TEXT } from '@/lib/portalLimits';
import { HEADING, image, itemsOf, longText, symbol, text } from './shared';
import { WHEN_AUTO, sourceOf } from './source';

const NOUN = { one: 'aventura', many: 'aventuras', feminine: true } as const;

/** Fixed links to the forum's own searches, shown under the list. */
const SHORTCUTS: IFormSchema = {
  title: 'Atalhos',
  description:
    'Botões com links fixos do fórum, abaixo da lista. Valem no Manual e no Automático.',
  type: 'array',
  items: { type: 'string', enum: ['mine', 'unanswered'] },
  'ui:widget': 'shortcuts',
};

/** Aventuras: o mural em destaque, escrito à mão ou vindo do fórum. */
const questsSchema: IFormSchema = {
  title: 'Aventuras',
  type: 'object',
  required: ['heading', 'source', 'items'],
  properties: {
    heading: HEADING,
    source: sourceOf('recentes', true),
  },
  // Right after the origin: Manual shows the list and then the shortcuts;
  // Automático shows the shortcuts and then the list, which is the reserve.
  if: WHEN_AUTO,
  then: {
    properties: {
      shortcuts: SHORTCUTS,
      items: itemsOf(
        'Itens de reserva',
        NOUN,
        'Usados se o fórum falhar ou não trouxer nada. Mínimo 1.',
        true
      ),
    },
  },
  else: {
    properties: {
      items: itemsOf('Aventuras', NOUN),
      shortcuts: SHORTCUTS,
    },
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
