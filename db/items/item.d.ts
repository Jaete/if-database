import type { Document, Types } from 'mongoose';
import type { CellValue } from '../../lib/itemColumns';
import type {
  IGrimoireSpell,
  IItemArmorClass,
  IItemDamage,
  IWeaponMode,
  ItemEffect,
  ItemKind,
  ItemTier,
} from '../../services/itemTopic.service';

/** Os 8 espaços da ficha (`equipment` em db/players). */
export type ItemSlot =
  | 'head'
  | 'torso'
  | 'legs'
  | 'feet'
  | 'hand'
  | 'offhand'
  | 'accessory1'
  | 'accessory2';

/** De onde o item veio e a chave estável que casa a reimportação. */
export interface IItemSource {
  source: 'forum' | 'app';
  topic: string;
  // Índice (a partir de 1) da mensagem do tópico; nulo em item do app.
  post: number | null;
  key: string;
}

export interface IItemWeapon {
  damage: IItemDamage;
  // Dano em duas mãos da arma Versátil quando difere da 1ª forma (bônus
  // próprio); ausente = a ficha usa "Versátil (NdY)" + o bônus da 1ª forma.
  twoHand?: IItemDamage | null;
  // Modos de ataque das armas especiais (Gunblade, Chakram, Bumerangue).
  modes?: IWeaponMode[] | null;
  modesKind?: 'choice' | 'sequence';
  // Textos do fórum ("45m a 182m", "+2m", "Após 6 disparos"), sem conversão.
  range: string | null;
  extraRange: string | null;
  shots: string | null;
  reload: string | null;
}

export interface IItemWarningRecord {
  type: string;
  message: string;
}

/**
 * Item do catálogo. O fórum é a fonte: a reimportação atualiza os campos, menos
 * os listados em `curatedFields` (editados pela staff no app).
 *
 * Quantidade e refino +1..+9 são de cada cópia na ficha, não daqui;
 * `enhancementBonus` é só o +N que o tier já embute.
 */
export interface IItemDoc extends Document {
  name: string;
  slug: string;
  kind: ItemKind;
  categoryId: Types.ObjectId;
  categoryKey: string;
  categoryName: string;
  // Loja de origem (tópico): t17, t18, t20, t24, t53 ou app.
  shop: string;

  tier: ItemTier | null;
  // Rank numérico original (loja de itens), antes de virar letra.
  tierRaw: number | null;
  enhancementBonus: number | null;

  price: number | null;
  availability: number | null;
  description: string | null;
  icon: string | null;

  slots: ItemSlot[];
  twoHanded: boolean;
  properties: string[];

  weapon: IItemWeapon | null;
  armor: IItemArmorClass | null;
  target: string | null;
  extra: Record<string, CellValue>;
  // Tamanho do pacote de munição ("x10 por compra").
  packSize: number | null;

  effectText: string | null;
  // Em `ref`, `effectId` é a chave exata do efeito com nome (`itemeffects.key`).
  effects: ItemEffect[];
  notes: string[];
  contents: IGrimoireSpell[] | null;

  source: IItemSource;
  curatedFields: string[];
  offShop: boolean;
  flags: string[];
  warnings: IItemWarningRecord[];

  createdAt?: Date;
  updatedAt?: Date;
}
