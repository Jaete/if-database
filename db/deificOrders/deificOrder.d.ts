export interface IOrderAbility {
  name: string;
  text: string;
}

export interface IOrderSpell {
  name: string;
  /** Spell circle. */
  level?: number;
  /** The canonical spell record; absent when the name does not resolve. */
  spellSlug?: string;
}

export type TChannelingAffinity = 'sagrada' | 'sombria';

export type TAspectKind = 'impeto' | 'amparo' | 'revelacao';

export interface IOrderAspect extends IOrderAbility {
  kind: TAspectKind;
}

/**
 * Cleric-only benefits of a deity. Weapons, domains and the divine trait belong
 * to the deity itself, and a deity may have no order.
 */
export default interface IDeificOrder {
  slug: string;
  name: string;
  deitySlug: string;
  classSlug: string;
  presentation?: string;
  /** Channel Energy affinity; the channeling rules are the class's. */
  affinity?: TChannelingAffinity;
  levelOneAbility?: IOrderAbility;
  grantedSpells: IOrderSpell[];
  aspects: IOrderAspect[];
  /** Hash of what the importer last wrote; see `services/importGuard`. */
  importHash?: string;
}
