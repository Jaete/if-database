import type { Document } from 'mongoose';

/**
 * O tópico do fórum que alimenta uma seção da loja. Os tópicos são apagados e
 * refeitos com outro número; a seção (`shop`) é a identidade estável e o link
 * é o que a staff aponta para o tópico de hoje.
 */
export interface IItemTopicLinkDoc extends Document {
  shop: string;
  // "t442-loja-arcana": o que vai depois da barra na URL do fórum.
  slug: string;
  createdAt?: Date;
  updatedAt?: Date;
}
