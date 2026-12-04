import type { IFormSchema } from '@/lib/formSchema/types';
import {
  PORTAL_LIST_MAX,
  PORTAL_LIST_MIN,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import { image, text } from './shared';

/** Mapa: o card do atlas, com uma lista curta e um botão de link. */
const mapSchema: IFormSchema = {
  title: 'Mapa',
  type: 'object',
  required: ['image', 'eyebrow', 'title', 'items', 'action'],
  properties: {
    eyebrow: {
      ...text('Sobretítulo', PORTAL_TEXT.short * 2),
      'ui:options': { half: true },
    },
    title: {
      ...text('Título', PORTAL_TEXT.title),
      'ui:options': { half: true },
    },
    items: {
      title: 'Linhas de texto',
      description: 'De 1 a 8, uma por linha, ao lado da arte.',
      type: 'array',
      minItems: PORTAL_LIST_MIN.mapItems,
      maxItems: PORTAL_LIST_MAX.mapItems,
      items: text('Linha', PORTAL_TEXT.label),
      'ui:options': { lineLabel: 'Linha {n}', addLabel: 'Adicionar linha' },
    },
    action: {
      title: 'Botão do mapa',
      type: 'object',
      required: ['label', 'href'],
      properties: {
        label: {
          ...text('Texto do botão', PORTAL_TEXT.label),
          'ui:options': { half: true },
        },
        href: {
          title: 'Link do botão',
          type: 'string',
          'ui:widget': 'link',
          'ui:options': { half: true },
        },
      },
    },
    image: image('Imagem do mapa', 'landscape'),
  },
};

export default mapSchema;
