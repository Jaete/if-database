export interface IDomainPower {
  /** Cleric level that grants it: 1 or 9. */
  level: number;
  name: string;
  text: string;
}

export interface IDomainSpell {
  /** Spell circle, 1 to 6. */
  level: number;
  name: string;
  /** Record in `spells`, absent while there is none. */
  spellSlug?: string;
}

export default interface IDomain {
  slug: string;
  name: string;
  /** Catalog chapter; organizes the list, restricts nothing. */
  group?: string;
  description?: string;
  /**
   * Narrator content still subject to balancing: served to players only on the
   * sheets of a published class that hold the domain.
   */
  powers?: IDomainPower[];
  grantedSpells?: IDomainSpell[];
  importHash?: string;
}
