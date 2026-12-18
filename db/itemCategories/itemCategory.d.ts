import type { Document } from 'mongoose';
import type { ItemKind } from '../../services/itemTopic.service';
import type { IItemSource, ItemSlot } from '../items/item.d';
import type { IColumnDef } from '../../lib/itemColumns';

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
  // Colunas definidas pelo admin; ausente = derivadas de `columns`
  // (`columnDefsOf`). A reimportação do fórum não toca neste campo.
  columnDefs?: IColumnDef[];
  // Seção da loja escolhida pelo admin (categoria do app). Sem uso na fase 1.
  shop?: string;
  notes: string[];

  source: IItemSource;
  curatedFields: string[];
  offShop: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}
