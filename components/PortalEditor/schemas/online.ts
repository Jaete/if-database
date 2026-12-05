import type { IFormSchema } from '@/lib/formSchema/types';
import { PORTAL_ONLINE, PORTAL_TEXT } from '@/lib/portalLimits';
import { text } from './shared';

/** A part's own switch; the hint sits next to it in the row. */
const part = (title: string, description: string): IFormSchema => ({
  title,
  description,
  type: 'boolean',
});

/**
 * Quem está no fórum: the title and four switches. The block has no "Ver
 * todas" button (the header keeps `action` and `indexTitle` stored empty), and
 * the live box "Agora no fórum" is drawn by the block card, not stored.
 */
const onlineSchema: IFormSchema = {
  title: 'Quem está no fórum',
  type: 'object',
  required: ['heading', 'show', 'limit'],
  properties: {
    heading: {
      title: 'Cabeçalho',
      type: 'object',
      required: ['title'],
      'ui:options': { bare: true },
      properties: {
        title: {
          ...text('Título', PORTAL_TEXT.title),
          'ui:options': {
            hint: 'Aparece na faixa do cabeçalho do bloco.',
          },
        },
      },
    },
    show: {
      title: 'Partes do bloco',
      type: 'object',
      required: ['now', 'last24h', 'record', 'totals'],
      'ui:options': { bare: true },
      properties: {
        now: part(
          'Mostrar online agora',
          'Os membros conectados agora, com link para o perfil. As contagens do topo aparecem sempre.'
        ),
        last24h: part(
          'Mostrar últimas 24 horas',
          'Quem passou pelo fórum no último dia. Começa recolhida; o visitante abre.'
        ),
        record: part(
          'Mostrar recorde',
          'O maior número de usuários online ao mesmo tempo, com a data como o fórum escreve.'
        ),
        totals: part(
          'Mostrar totais',
          'Membros e mensagens do fórum. Some sozinho quando o fórum não informa.'
        ),
      },
    },
    limit: {
      title: 'Nomes em “Online agora”',
      type: 'integer',
      minimum: PORTAL_ONLINE.limit.min,
      maximum: PORTAL_ONLINE.limit.max,
      default: PORTAL_ONLINE.limit.default,
      'ui:widget': 'online-limit',
    },
  },
};

export default onlineSchema;
