import type {
  IClassKit,
  IKitClassification,
  IKitCreation,
  IKitEnergyRule,
  IKitLimit,
  IKitProficiencyGrant,
  IKitRequirement,
} from '../../db/classes/classKit.d';
import type { AttributeKey } from '../stats';

export interface IClassDocIssue {
  level: 'error' | 'warning';
  where: string;
  line?: number;
  message: string;
}

/**
 * What the document only says in prose. Every entry quotes the excerpt it comes
 * from; a quote that is not in the document fails the import.
 */
export interface IClassOverlay {
  /** File name of the document this overlay completes. */
  document?: string;
  slug?: string;
  expected?: Record<string, number>;
  /** Headings, besides "Habilidades-base", whose powers are base abilities. */
  baseSections?: string[];
  /** Save DC of archetypes that state it in prose instead of a "CD:" line. */
  archetypeDc?: { id: string; dc: string; quote: string }[];
  /** Combat rules of the class; every name must be in its quote. */
  combat?: {
    unarmored?: {
      ref: string;
      setId: string;
      integrated?: {
        ref: string;
        attributes: AttributeKey[];
        quote: string;
      };
      quote: string;
    };
    /** The dice come from the "Níveis" table of the power. */
    martialArts?: {
      ref: string;
      categories: string[];
      bodyWeapons: string[];
      weapons: string[];
      quote: string;
    };
  };
  /** An archetype's own energy die; the quote states die, level and attribute. */
  archetypeEnergy?: (IKitEnergyRule & { id: string; quote: string })[];
  /**
   * An archetype that casts. The circles come from the table of the power
   * `ref`; `quote` states the attribute and `onlyQuote` the classification.
   */
  archetypeCasting?: {
    id: string;
    ref: string;
    attribute: AttributeKey;
    quote: string;
    only?: 'protection';
    onlyQuote?: string;
  }[];
  /**
   * Proficiencies an archetype ability gives. The quote is in the power `ref`
   * and names the skill.
   */
  archetypeProficiencies?: (Omit<IKitProficiencyGrant, 'powerId'> & {
    id: string;
    ref: string;
    quote: string;
  })[];
  archetypeLevel?: { level: number; quote: string };
  stanceSwitch?: { type: string; quote: string };
  /** The level 1 sheet: each part with the line of the document it reads. */
  creation?: {
    savingThrows: IKitCreation['savingThrows'] & { quote: string };
    skills: IKitCreation['skills'] & { quote: string };
    equipment: IKitCreation['equipment'] & { quotes: string[] };
    gil: { amount: number; quote: string };
  };
  requirements?: {
    /** "archetype:<id>", a power ref ("P101") or "power:<id>". */
    target: string;
    requirement: IKitRequirement;
    quote: string;
  }[];
  /**
   * Any classification field (`activations`, `activationMode`,
   * `activationVariesBy`, `feature`) replaces what the label gave, all four.
   */
  powers?: (IKitClassification & {
    ref: string;
    limits?: IKitLimit[];
    trigger?: string;
    duration?: string;
    range?: string;
    /** Must be in the quote, literally. */
    limitNote?: string;
    /** Refs of the powers this one changes. */
    /**
     * Every power this one upgrades. A technique waits for them only while all
     * are still ahead, so list the ones it already works on too.
     */
    improves?: string[];
    /** For a text that allows a second pick without saying "repetível". */
    repeatable?: { distinctChoice: boolean };
    /** The text explains the part of the cost cell the parser left open. */
    costsExplained?: boolean;
    /** General technique slots the ability gives, stated in the quote. */
    generalPicks?: number;
    /** Also learnable by retraining once the character reaches its level. */
    retrainByLevel?: boolean;
    quote: string;
  })[];
  /**
   * The document lets the initial retraining pick by the character's level, so
   * every technique gets `retrainByLevel`.
   */
  retrainAtCurrentLevel?: { quote: string };
  /**
   * Archetype powers resolved against the archetype's save DC. When present it
   * is the whole list: every other archetype power is marked as not using it.
   */
  usesDc?: { ref: string; quote: string }[];
  choiceSets?: {
    id: string;
    name: string;
    archetypeId?: string;
    powerRef?: string;
    picks?: { level: number; count: number }[];
    picksFormula?: string;
    options?: string[];
    optionsFromTable?: { ref: string; column: number };
    freeText?: boolean;
    /** The options are skills the sheet becomes proficient in. */
    grantsSkill?: boolean;
    replaces?: string;
    /** The ability that teaches every remaining option at its level. */
    learnsAll?: { ref: string; quote: string };
    /** Only the options held in this set, declared before, may be taken. */
    masteredIn?: string;
    pending?: string[];
    quote: string;
  }[];
  resources?: {
    id: string;
    name: string;
    archetypeId?: string;
    min?: number;
    max?: number;
    minFormula?: string;
    maxFormula?: string;
    pending?: string[];
    quote: string;
  }[];
  pendings?: { target: string; text: string; quote: string }[];
}

export interface IDocPending {
  /** "nivel:1", "P95", "archetype:defensor", "classe"... */
  target: string;
  text: string;
}

export interface IDocReview {
  target: string;
  /** Editorial remark found inside a public text; never cut automatically. */
  excerpt: string;
}

export interface IDocUnclassified extends IDocPending {
  id: string;
  name: string;
  /** The activation label the document gives, if any. */
  label?: string;
}

export interface IClassDocResult {
  kit: IClassKit | null;
  pendings: IDocPending[];
  review: IDocReview[];
  /** Powers with no activation defined, each with the reason. */
  unclassified: IDocUnclassified[];
  issues: IClassDocIssue[];
  /** Lines left out on purpose, with the reason. */
  ignored: { line: number; reason: string; text: string }[];
  counts: Record<string, number>;
}
