import type { Document } from 'mongoose';
import type { ItemKind } from '../../services/itemTopic.service';
import type { IItemSource, ItemSlot } from '../items/item.d';

/** Categoria de loja ("Arcos", "Vestes"): um post/tabela do Mercado. */
export interface IItemCategoryDoc extends Document {
  name: string;
  // Único só junto do tópico; a chave única é `key` (`t17:arcos`).
  slug: string;
  key: string;
  topic: string;
  kind: ItemKind;
  banner: string | null;
  description: string;
  properties: string[];
  defaultSlots: ItemSlot[];
  twoHanded: boolean;
  // Cabeçalhos da tabela do fórum: as colunas extras da categoria.
  columns: string[];
  notes: string[];

  source: IItemSource;
  curatedFields: string[];
  offShop: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}
