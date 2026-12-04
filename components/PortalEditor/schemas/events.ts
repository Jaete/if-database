import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_TEXT } from '@/lib/portalLimits';
import { HEADING, image, itemsOf, longText, text } from './shared';

const MONTHS = [
  'JAN',
  'FEV',
  'MAR',
  'ABR',
  'MAI',
  'JUN',
  'JUL',
  'AGO',
  'SET',
  'OUT',
  'NOV',
  'DEZ',
] as const;

/** Eventos: os próximos, em ordem de data. */
const eventsSchema: IFormSchema = {
  title: 'Eventos',
  type: 'object',
  required: ['heading', 'items'],
  properties: {
    heading: HEADING,
    items: itemsOf('Eventos', { one: 'evento', many: 'eventos' }),
  },
  $defs: {
    item: {
      type: 'object',
      required: ['title', 'day', 'month', 'subtitle', 'copy', 'image'],
      properties: {
        title: text('Título', PORTAL_TEXT.title),
        day: text('Dia', 8, {
          'ui:options': { placeholder: '01', half: true },
        }),
        month: {
          title: 'Mês',
          type: 'string',
          enum: MONTHS,
          'ui:widget': 'select',
          'ui:options': { half: true },
        },
        subtitle: text('Tipo', PORTAL_TEXT.subtitle, {
          'ui:options': { hint: 'Ex.: Evento global, Competição' },
        }),
        image: image('Imagem', 'landscape'),
        copy: longText('Texto do diálogo'),
      },
    },
  },
};

export default eventsSchema;
