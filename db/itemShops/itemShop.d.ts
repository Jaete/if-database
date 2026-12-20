import type { Document } from 'mongoose';

/** Seção da loja criada pela staff (complementa as seções fixas). */
export interface IItemShopDoc extends Document {
  key: string;
  name: string;
  label: string;
  order: number;
  createdAt?: Date;
  updatedAt?: Date;
}
