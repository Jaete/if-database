import type { Document } from 'mongoose';
import type {
  ItemEffect,
  ItemEffectScope,
} from '../../services/itemTopic.service';
import type { IItemSource } from '../items/item.d';

/**
 * Efeito com nome ("Perseguidora"). Os itens o referenciam pela chave exata
 * (`efeitosRanged.perseguidora`), nunca só pelo nome: o mesmo nome existe em
 * seções diferentes com texto diferente.
 */
export interface IItemEffectDef extends Document {
  // `<escopo>.<nome em camelCase>`, único.
  key: string;
  scope: ItemEffectScope;
  section: string;
  name: string;
  description: string;
  // Mecânicas que dá para ler sem ambiguidade; o resto fica só no texto.
  mechanics: ItemEffect[];
  // Item de lista aninhada malformada do t280 ("Fugir" dentro de "Dominadora").
  subEntryOf: string | null;

  source: IItemSource;
  curatedFields: string[];
  offShop: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}
