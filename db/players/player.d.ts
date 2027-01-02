import type { IShopDelivery } from '../../lib/creationShop';
import type { AttributeKey } from '../../lib/stats';
import type { ItemSlot } from '../items/item.d';
import ICitizen from '../citizens/citizen';
import type { IDivinePick } from '../../lib/pantheon/divineGrants';
import type { ICatalogPick } from '../../lib/catalogPicks';
import type { IGrantPick } from '../../lib/grantedTalents';
import type { ISheetChoice, ISheetTechnique } from '../../lib/classRules/types';
import type {
  AttributeMethod,
  Base,
  ICreationGrantPicks,
  PlayerStatus,
} from '../../lib/creation';
import type { ISpeedSpec } from '../../lib/raceRules';
import type {
  ISheetCrossEvolution,
  ISheetEvolution,
  ISheetOriginCity,
} from '../../lib/crossEvolution';
import type {
  IFeatureChoiceRecord,
  IFeaturePick,
  ILevelLock,
  INovelty,
} from '../../lib/levelUp';

/** Creation of a class 2.0 (`edition === 2`): the picks of level 1. */
export interface ICreationKit {
  saveChoice?: AttributeKey;
  techniques?: { powerId: string; option?: string }[];
  choices?: ISheetChoice[];
  /** Starting grant id → catalog item id. */
  equipment?: Record<string, string>;
  /** Extra choice id → the option taken. */
  extraChoices?: Record<string, string>;
  /** What the class put on the sheet, so that changing it takes it back. */
  granted?: {
    items: { grant: string; itemId: string; at: ItemSlot | 'inventory' }[];
    extras: string[];
  };
}

/** O que a dona escolheu na criação e que a ficha pronta não mostra sozinha. */
export interface ICreationState {
  kit?: ICreationKit;
  /**
   * Shop of the creation: the cart the player wants and what was delivered and
   * charged from the starting Gil (`lib/creationShop.ts`).
   */
  shop?: {
    cart?: { itemId: string; packs: number }[];
    granted?: IShopDelivery[];
  };
  /** This sheet rolls its origin city (set on new and marked sheets). */
  originRoll?: boolean;
  /** The staff removed a rolled origin: the roll never restores it. */
  originCleared?: boolean;
  method?: AttributeMethod;
  /** Valores base atribuídos a cada atributo (antes dos bônus da raça). */
  base?: Base;
  /** Os totais da rolagem 4d6 ficam em `creationrolls`; aqui só o vínculo. */
  rollId?: string;
  /** O atributo de cada "+N à escolha" da raça, na ordem. */
  racialPicks?: string[];
  /** As opções "ou" do nível 1, uma por concessão com escolha. */
  featureChoices?: string[];
  /**
   * A resposta às características do nível 1 que mandam escolher algo (Armeiro:
   * a arma). Mesmo formato de `player.featurePicks`, sem o nível (é sempre 1).
   */
  featurePicks?: { feature: string; value: string }[];
  /**
   * A resposta às concessões de talento com escolha do nível 1 (Estilo do
   * Atirador). Mesmo formato de `player.grantPicks`, sem o nível.
   */
  grantPicks?: { grant: string; name: string }[];
  /** O gil rolado (a rolagem em si fica em `creationrolls`). */
  startingGil?: number;
  /** As perícias da CLASSE escolhidas; as raciais ficam em `grants`. */
  classSkills?: string[];
  /**
   * Ajuste do narrador nas perícias (só a staff escreve): leva a perícia direto
   * ao nível 0, 1 ou 2, venha a proficiência de onde vier. O que passa das
   * fontes da classe e da raça entra como fonte `staff`.
   */
  staffSkills?: { name: string; level: 0 | 1 | 2 }[];
  /**
   * Speed set by the staff (only staff writes it): each value wins over the one
   * computed from the race and survives recalculation; 0 removes a mode.
   */
  staffSpeed?: ISpeedSpec;
  /** O que a dona escolheu nas concessões da raça ("Concede na criação"). */
  grants?: Partial<ICreationGrantPicks>;
  /** Idioma extra escolhido (recomendado, não obrigatório). */
  extraLanguage?: string;
  submittedAt?: string;
}

export interface IReviewEntry {
  kind: 'submit' | 'return' | 'approve';
  notes?: string;
  steps?: string[];
  by: string;
  at: string;
}

/**
 * The CHOICES of a class 2.0 (`edition === 2`). The archetype id lives in
 * `archetype.slug`; granted abilities are never stored.
 */
export interface IClassPicks {
  techniques?: ISheetTechnique[];
  choices?: ISheetChoice[];
  archetypeChosenAtLevel?: number;
  /** The one-time retraining of the archetype choice is gone. */
  retrainClosed?: boolean;
}

/**
 * Personagem de jogador. Em dados é um cidadão com dono e procedência.
 *
 * "Jogador" aqui é a pessoa — uma conta do fórum que já existe em `db/users`.
 * Um jogador tem vários personagens, então o vínculo mora neste lado.
 */
export default interface IPlayer extends ICitizen {
  /** Mana reserve of a class 2.0 archetype; `null` once lost. */
  mana?: { current: number; max: number } | null;
  /** Faith: `current` absent = full pool; `max` and `dc` are staff overrides. */
  faith?: { current?: number; max?: number; dc?: number } | null;
  /** Temporal Fragments: `current` absent = full; `max` is a staff override. */
  fragments?: { current?: number; max?: number } | null;
  /** Chi and Mana no maximum shows right now; server only, never read out. */
  reserveHeld?: { chi?: number; mana?: number; faith?: number } | null;
  // Chave para db/users, onde forumUserId é unique + sparse.
  ownerForumUserId?: number;
  // Desnormalizado para listar e buscar sem join.
  ownerUsername?: string;
  // Tópico do fórum de onde a ficha veio, quando importada.
  forumTopicUrl?: string;
  importedAt?: Date;
  /** Free text, set by the staff only. A map location id may join it later. */
  location?: string;
  /**
   * Onde a ficha está no caminho da criação. Ausente = ficha antiga, já aceita.
   * Só os serviços de criação escrevem aqui (services/creation.service.ts).
   */
  status?: PlayerStatus;
  creation?: ICreationState;
  review?: IReviewEntry[];
  divinePick?: IDivinePick;
  originCity?: ISheetOriginCity;
  crossEvolution?: ISheetCrossEvolution;
  /** Derived on read from `crossEvolution`; never stored. */
  evolution?: ISheetEvolution;
  levelLocks?: ILevelLock[];
  featureChoices?: IFeatureChoiceRecord[];
  catalogPicks?: ICatalogPick[];
  grantPicks?: IGrantPick[];
  featurePicks?: IFeaturePick[];
  classPicks?: IClassPicks | null;
  novelties?: INovelty[];
}
