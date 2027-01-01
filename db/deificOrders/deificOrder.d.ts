export interface IOrderAbility {
  name: string;
  text: string;
}

export interface IOrderSpell {
  name: string;
  /** Spell circle. */
  level?: number;
  spellSlug?: string;
}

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
  levelOneAbility?: IOrderAbility;
  grantedSpells: IOrderSpell[];
  channeling?: {
    sagrada?: IOrderAbility;
    sombria?: IOrderAbility;
  };
  aspects: IOrderAspect[];
}
