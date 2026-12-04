import { Document } from 'mongoose';

// === Combate ===

export interface IAC {
  value?: number;
  formula?: string; // ex: "15 (armadura de couro batido, escudo)"
}

export interface IHP {
  value?: number;
  formula?: string; // ex: "45 (6d8 + 18)"
}

export interface ISpeed {
  walk?: number;
  fly?: number;
  swim?: number;
  climb?: number;
  burrow?: number;
  note?: string; // ex: "voa 60 pés (paira)"
}

export interface ICombat {
  ac?: IAC;
  hp?: IHP;
  speed?: ISpeed;
}

// === Atributos ===

export interface IStats {
  str?: number;
  dex?: number;
  con?: number;
  int?: number;
  wis?: number;
  cha?: number;
}

// === Proficiências ===

export interface ISavingThrow {
  attribute?: string; // ex: "Destreza"
  value?: number; // valor base de 0 a 30
}

/** Uma parcela de bônus, com a procedência que a justifica. */
export interface IBonus {
  value: number;
  source?: string; // ex: "Manto élfico", "Talento: Observador"
}

export interface ISkill {
  name?: string; // ex: "Percepção"
  // Derivado: modificador final do atributo, mais o bônus de proficiência
  // quando `proficient`, mais `bonus`. Guardado para quem só lê o documento
  // (o drawer do fórum), mas recalculado pelo formulário a cada edição.
  value?: number;
  proficient?: boolean;
  // De onde vem a proficiência (classe, cada concessão da raça, o narrador).
  // Duas fontes = especialização (o bônus de proficiência vale duas vezes); o
  // teto é duas. Ausente nos documentos antigos, que só têm `proficient`
  // (uma fonte, de origem desconhecida). Ver lib/skills.ts.
  proficiencySources?: { source: string; label?: string; grant?: string }[];
  // A staff mexeu no nível desta perícia: a decisão é definitiva e nenhum
  // recálculo a partir da classe ou da raça a desfaz (também marca a remoção:
  // `proficient: false` com este campo é "a staff zerou").
  staffOverride?: boolean;
  // A staff mexeu no nível desta perícia: a decisão é definitiva e nenhum
  // recálculo a partir da classe ou da raça a desfaz (também marca a remoção:
  // `proficient: false` com este campo é "a staff zerou").
  staffOverride?: boolean;
  // Total dos bônus extras da perícia. Continua sendo um número só porque o
  // formulário completo do app o edita assim, e os documentos antigos só têm
  // isto — mas quando `bonuses` existe, este campo é a SOMA daquela lista e é
  // regravado junto.
  bonus?: number;
  // Detalhamento do bônus: cada parcela com a sua origem. Ausente nos
  // documentos anteriores a este campo, que têm apenas o total em `bonus`.
  bonuses?: IBonus[];
}

export interface IProficiencies {
  savingThrows?: ISavingThrow[];
  skills?: ISkill[];
  weapons?: string[]; // ex: ["armas simples", "espadas longas"]
  armor?: string[]; // ex: ["armaduras leves", "escudos"]
  tools?: string[]; // ex: ["ferramentas de ladrão", "kit de alquimia"]
  /**
   * Decisão da staff por categoria de arma (chave = `categoryKey` do item):
   * vale antes do texto livre de `weapons`. Só fichas de jogador.
   */
  weaponOverrides?: Record<string, boolean>;
}

// === Defesas ===

export interface IDefenses {
  vulnerabilities?: string[]; // ex: ["fogo", "cortante"]
  resistances?: string[]; // ex: ["frio", "veneno"]
  damageImmunities?: string[]; // ex: ["fogo", "necrótico"]
  conditionImmunities?: string[]; // ex: ["envenenado", "atordoado"]
}

// === Sentidos ===

export interface ISenses {
  passivePerception?: number;
  darkvision?: number;
  blindsight?: number;
  tremorsense?: number;
  truesight?: number;
}

// === Traços / Habilidades Passivas ===

export interface ITrait {
  name?: string;
  description?: string;
}

// === Ações (ações, bônus, reações, lendárias) ===

export interface IAction {
  name?: string;
  description?: string;
}

// === Conjuração de Magias ===

export interface ISpell {
  name?: string;
  description?: string;
  usage?: string; // ex: "à vontade", "3/dia", "Recarga 5-6"
}

export interface ISpellLevel {
  level?: number; // 0 para cantrips, 1-9 para magias
  slots?: number; // espaços de magia disponíveis
  spells?: ISpell[];
}

export interface ISpellcasting {
  ability?: string; // ex: "Inteligência"
  saveDC?: number; // ex: 13
  attackBonus?: number; // ex: +5
  casterLevel?: number; // ex: 9
  spellLevels?: ISpellLevel[];
}

// === Fonte ===

export interface ISource {
  book?: string; // ex: "Monster Manual"
  page?: number; // ex: 166
}

// === Interface Principal ===

export default interface ICreature extends Document {
  slug: string;
  name: string;
  size?: string;
  type?: string; // Tipo da criatura (Humanoide, Dragão, etc.)
  alignment?: string;
  rarity?: string;
  icon?: string;
  image?: string;
  subtitle?: string;
  description?: string;
  combat?: ICombat;
  stats?: IStats;
  proficiencies?: IProficiencies;
  defenses?: IDefenses;
  senses?: ISenses;
  languages?: string[];
  traits?: ITrait[];
  spellcasting?: ISpellcasting;
  actions?: IAction[];
  bonusActions?: IAction[];
  reactions?: IAction[];
  legendaryActions?: IAction[];
  source?: ISource;
  createdAt: Date;
  updatedAt: Date;
}
