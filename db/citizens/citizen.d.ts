import type { ISpeedSpec } from '../../lib/raceRules';
import ICreature, { type ICombat } from '../creatures/creatures';
import type { IAcClassRule } from '../../lib/armorClassRules';
import type { IAcAdjustment } from '../../lib/combatMath';
import type { IGrantedTalent, IPendingGrant } from '../../lib/grantedTalents';
import type { IPendingFeaturePick } from '../../lib/pendingPicks';
import type {
  IInventoryLine,
  ILegacyItem,
  ISlotCopy,
} from '../../lib/sheetItems';
// Um espaço do equipamento: a cópia de um item do catálogo (ficha nova) ou o
// texto cru / { name, description } das fichas antigas (ver lib/sheetItems.ts).
type IItem = ISlotCopy | ILegacyItem;

// ============================================================
// Atributos com Breakdown (Valor / +Raça / +Classe / Total / Mod)
// ============================================================

export interface IStatDetail {
  base: number;
  raceBonus?: number;
  classBonus?: number;
  /** Cross-race evolution bonus, apart from the racial one. */
  evolutionBonus?: number;
  /** Cut at 20 on creation: the total never goes past it. */
  capped?: boolean;
  total: number;
  modifier: number;
}

export interface IPlayerStats {
  str?: IStatDetail;
  dex?: IStatDetail;
  con?: IStatDetail;
  int?: IStatDetail;
  wis?: IStatDetail;
  cha?: IStatDetail;
}

// ============================================================
// Experiência
// ============================================================

export interface IExperience {
  current: number;
  nextLevel: number;
}

// ============================================================
// Chi (recurso homebrew — espécie de mana/ki)
// ============================================================

export interface IChi {
  current: number;
  max: number;
}

// ============================================================
// Profissões
// ============================================================

export interface ISubProfession {
  name: string;
}

export interface IProfession {
  name: string;
  subProfessions?: ISubProfession[];
}

// ============================================================
// Conjuração de Magias (foco em jogador)
// ============================================================

export interface IPlayerSpell {
  /**
   * Presente só nas magias que vieram do grimório, resolvidas na leitura a
   * partir de `spellRefs`. É o que permite removê-las de novo antes de gravar,
   * para que o vínculo não se transforme numa cópia embutida.
   */
  spellId?: string;
  /** Resolved with `spellId`, never stored. */
  slug?: string;
  name: string;
  prepared: boolean; // true = preparada, false = conhecida mas não preparada
  /** Class 2.0: personal Mana cost. */
  mpCost?: number | null;
  /** From the grimoire: the "Proteção" classification. */
  protection?: boolean;

  // Ficha da magia. Tudo texto livre, como vem das fontes do sistema: as
  // classes chegam como "bardo, mago" e os componentes como "V, S, M (uma
  // pena)", e dividir isso em listas perderia as observações entre parênteses.
  school?: string; // ex: "Transmutação"
  classes?: string; // ex: "bardo"
  castingTime?: string; // ex: "1 ação"
  range?: string; // ex: "Pessoal"
  components?: string; // ex: "V, S"
  duration?: string; // ex: "Instantânea; veja o texto"
  target?: string; // ex: "1 criatura viva"
  area?: string; // ex: "linha de 9 metros"
  effect?: string; // ex: "2 raios"
  save?: string; // ex: "Vontade anula (inofensivo)"
  spellResistance?: string; // ex: "sim (inofensivo)"
  use?: string; // ex: "1/dia", "À vontade"
  description?: string;
}

export interface IPlayerSpellLevel {
  level: number; // 0 para truques, 1-9 para círculos
  slotsTotal: number;
  slotsUsed: number;
  spells?: IPlayerSpell[];
}

/**
 * Vínculo entre uma ficha e uma magia do grimório.
 *
 * Guarda só o id e o que é estado de quem conjura. O resto da magia mora na
 * coleção `spells` e é resolvido na leitura — corrigir a descrição no grimório
 * corrige em todas as fichas que a têm, que é a razão de existir a entidade
 * separada. O círculo também vem de lá, não daqui.
 */
export interface IPlayerSpellRef {
  spellId: string;
  prepared: boolean;
}

export interface IPlayerSpellcasting {
  ability: string; // ex: "Inteligência", "Sabedoria", "Carisma"
  saveDC: number;
  attackBonus: number;
  casterLevel: number;
  cantripsKnown?: number;
  spellsKnown?: number;
  spellLevels?: IPlayerSpellLevel[];

  /**
   * Magias ligadas ao grimório. Convivem com as de `spellLevels`, que são as
   * cópias embutidas das fichas importadas antes do grimório existir: na
   * leitura, as duas origens são fundidas por círculo.
   *
   * Numa ficha ligada a uma classe, são elas as magias PREPARADAS — as
   * conhecidas não se guardam, porque são todas as da classe até `maxCircle`.
   */
  spellRefs?: IPlayerSpellRef[];

  // Class 2.0: staff overrides of the casting numbers the kit derives.
  castAbility?: string | null;
  castDC?: number | null;
  castAttack?: number | null;

  // ── Derivados da tabela da classe, nunca gravados ──
  //
  // Só existem quando a ficha tem `classId`. Ver
  // services/classSpells.service.ts.

  /** Quantas magias podem ficar preparadas: a soma dos espaços de todos os círculos. */
  preparedLimit?: number;
  /** Maior círculo conjurável. É até ele que o personagem conhece as magias da classe. */
  maxCircle?: number;
}

// ============================================================
// Equipamento Expandido (slots equipados + mochila + gil)
// ============================================================

export interface IEquipment {
  head?: IItem;
  torso?: IItem;
  legs?: IItem;
  feet?: IItem;
  hand?: IItem;
  offhand?: IItem;
  accessory1?: IItem;
  accessory2?: IItem;
  gil?: number;
  // O texto antigo da mochila; na tela é "Anotações".
  backpack?: string;
  // O inventário de itens do catálogo (só fichas de jogador).
  inventory?: IInventoryLine[];
}

// ============================================================
// Habilidade de Cidadão (classe/raça/antecedente)
// ============================================================

export interface ICitizenAbility {
  name?: string;
  description?: string;

  /**
   * De onde a habilidade veio. Ausente = digitada à mão na ficha.
   *
   * `'class'` marca o que a classe ligada concede no nível do personagem;
   * `'archetype'`, a habilidade do arquétipo escolhido (ver `ICitizenArchetype`).
   * Essas entradas são resolvidas na leitura, nunca gravadas: a descrição mora
   * na classe, e corrigi-la lá corrige em todas as fichas daquela classe — a
   * mesma razão de `spellRefs` não embutir a magia.
   */
  source?: 'class' | 'archetype' | 'race' | 'evolution';
  /** Nível da classe em que a habilidade foi concedida. Só com `source`. */
  level?: number;

  // ── Só nas de `source: 'race'` (e `origin` nas de 'evolution') ──

  /** De onde a raça a deu: "Elfos", "Elfos · Drows". */
  origin?: string;
  /** Pela regra do Mestiço que a trouxe, quando a raça é mista. */
  via?: 'hybridHeritage' | 'dominantBlood';
  /** Rótulo curto da etiqueta de origem: "raça", "raça base", nome da sub-raça. */
  originTag?: string;
  /** A opção escolhida numa habilidade com `options[]`. */
  option?: string;
  /**
   * Números da habilidade já resolvidos para o personagem (dano do nível
   * atual, CD, elemento da linhagem). Derivado na leitura, nunca gravado.
   */
  facts?: { label: string; value: string }[];
  /** Point-based heritage only. */
  staffGranted?: boolean;
  /**
   * A requirement is missing, so it does nothing; or its number waits for the
   * staff because of anatomy. Never in the public read.
   */
  noEffect?: boolean;
  pendingAnatomy?: boolean;
}

/**
 * O arquétipo do personagem — a subclasse que ele escolhe ao chegar no nível
 * que a tabela da classe marca, e as habilidades dela que ele foi pegando.
 *
 * Guarda só a ESCOLHA, pelos mesmos motivos de `spellRefs`: o arquétipo oferece
 * muito mais habilidades do que o personagem chega a ter — é com elas que se
 * monta a build — e embutir as escolhidas congelaria a descrição no estado em
 * que o códice estava no dia.
 *
 * Quantas cabem não é escolha de ninguém: é a contagem das linhas
 * "Habilidade de Arquétipo" da tabela até o nível da ficha.
 */
export interface ICitizenArchetype {
  /** Slug do arquétipo dentro da classe ligada. */
  slug?: string;
  /** Nomes das habilidades escolhidas, na ordem em que foram pegas. */
  features?: string[];

  // ── Derivados na leitura, nunca gravados ──
  // Mesma divisão de `IPlayerSpellcasting`: saem da tabela da classe, e gravá-los
  // deixaria um número que a próxima leitura contradiz.

  /** Nome do arquétipo escolhido, para a ficha não precisar do códice. */
  name?: string;
  /** Nível em que a classe manda escolher o arquétipo. */
  pickLevel?: number;
  /** Quantas habilidades de arquétipo o nível atual já concede. */
  featureSlots?: number;
  /** Quantas vagas de habilidade são fixas (concessão de opção única). */
  fixedSlots?: number;
  /**
   * Vagas "Habilidade de Arquétipo ou Talento" até o nível da ficha, com o
   * ramo gravado (`undefined` = a decidir). Derivado.
   */
  branchLevels?: { level: number; use?: 'archetype' | 'talent' }[];
}

/** O ramo escolhido numa vaga "Habilidade de Arquétipo ou Talento". */
export interface IArchetypeBranch {
  level: number;
  use: 'archetype' | 'talent';
}

/** Uma habilidade racial apontada pela origem, sem copiar o texto. */
export interface ICitizenRaceTraitRef {
  /** Slug da raça de onde a habilidade vem. */
  race: string;
  /** Slug da sub-raça, quando a habilidade é de uma sub-raça. */
  subrace?: string;
  name: string;
}

/**
 * O que o jogador escolheu dentro da raça.
 *
 * Numa raça comum, só a sub-raça: as habilidades em comum da raça SOMAM às
 * da sub-raça. Sem sub-raça, ficam as em comum mais as da raça base
 * (`baseOnlyTraits`).
 *
 * Numa raça mista (com `choiceRules` — o Mestiço), a raça em si não concede
 * habilidade nenhuma: o personagem é uma mistura de `parents`, ganha as
 * habilidades em comum da dominante (Sangue Forte) e as que escolheu entre
 * as das raças de origem (Herança Híbrida).
 */
export interface ICitizenRaceChoice {
  subrace?: string;
  /** Slug de uma linhagem da raça (`IRace.lineages`). Ex.: 'rubra'. */
  lineage?: string;
  /**
   * "Linhagem familiar": particularidade hereditária livre dentro da raça
   * (Golden Retriever, Bisão...). Sem efeito mecânico; até 80 caracteres.
   */
  familyLine?: string;
  /** Slug de uma evolução racial (`IRace.evolutions`). Ex.: 'elfo-estelar'. */
  evolution?: string;
  /** Slugs das raças de origem. Ex.: ['elfos', 'humanos']. */
  parents?: string[];
  /** Chave da origem dominante (`lib/hybrid/origins`). */
  dominantParent?: string;
  hybridTraits?: ICitizenRaceTraitRef[];
  /** Sub-race and lineage of each origin, keyed by origin key. */
  parentChoices?: { [slug: string]: { subrace?: string; lineage?: string } };
  /** Traits granted by the staff, outside the budget and every rule. */
  staffTraits?: ICitizenRaceTraitRef[];
  /**
   * A opção escolhida em cada habilidade racial que manda escolher uma ("Chamado
   * da Constelação" do Elfo Estelar). Vale tanto para as habilidades da raça
   * quanto para as escolhidas pela Herança Híbrida. `ref` é a mesma referência
   * da habilidade; `option` é o nome de uma das `options[]` dela.
   */
  traitOptions?: ICitizenRaceTraitOption[];
}

export interface ICitizenRaceTraitOption {
  ref: ICitizenRaceTraitRef;
  option: string;
}

/**
 * O que a placa de linhagem precisa da raça, resolvido na leitura — nunca
 * gravado. Quem só lê a ficha não baixa o catálogo de raças.
 */
export interface IPlayerLineage {
  slug: string;
  name: string;
  /** Texto curto para a linha do topo: "Elfos (Drows)", "Mestiço (A + B)". */
  label: string;
  unique: boolean;
  mixed: boolean;
  /** Sub-raça escolhida, quando há. */
  subrace?: { slug: string; name: string };
  /** Linhagem dracônica escolhida (raças com `lineages`). */
  draconic?: { slug: string; name: string; element: string; color: string };
  /** Evolução racial da ficha (Elfo Estelar). */
  evolution?: { slug: string; name: string; access?: string };
  /** A linhagem familiar livre, como o jogador escreveu. */
  familyLine?: string;
  /** A raça tem sub-raças a escolher (ou não) — para o botão "Escolher sub-raça". */
  hasSubraces: boolean;
  /** Frases de incremento de atributo, raça primeiro e sub-raça depois. */
  abilityScoreIncrease: string[];
  speed?: string;
  size?: string;
  languages?: string;
  image?: { url: string; focus?: string };
  /** Race icon, for the diamond that stands in for the art. */
  crest?: string;
  /** Só nas mistas: as raças de origem, a dominante primeiro. */
  parents: {
    /** Origin key: unique even when both origins are the same race. */
    key: string;
    slug: string;
    name: string;
    /** `name`, or the sub-race's when both origins are the same race. */
    label: string;
    dominant: boolean;
    image?: { url: string; focus?: string };
    crest?: string;
    /** Point-based heritage only. */
    subrace?: { slug: string; name: string };
    draconic?: { name: string; element: string; color: string };
  }[];
  /** Point-based heritage only: biology of the dominant origin, display only. */
  maturity?: string;
  longevity?: string;
  /** Mixed with point-based heritage (the fields below only exist then). */
  pointBased?: boolean;
  /** Something is missing or blocked; all a visitor learns about it. */
  incomplete?: boolean;
  /** `speed` mode by mode, in meters. */
  speedModes?: ISpeedSpec;
  /** Warnings and narrator review items. Never in the public read. */
  warnings?: string[];
  /** Quantas habilidades a escolha concede hoje. */
  traitCount: number;
  /** O que falta na escolha, em pt-BR. Vazio = completa. */
  issues: string[];
  /** Passo do seletor onde cada pendência se resolve. */
  issueStep?:
    | 'raca'
    | 'subraca'
    | 'origens'
    | 'sangue'
    | 'heranca'
    | 'linhagem'
    | 'opcoes';
  /** Herança Híbrida: quantas escolheu e quantas cabem. */
  hybridPicked?: number;
  hybridCount?: number;
  hybridNames?: string[];
}

/**
 * Um talento da ficha. A ficha guarda `key`, `level` e `name`; o resto é
 * resolvido na leitura a partir do catálogo (talentos gerais ou os da classe).
 */
export interface ICitizenTalent {
  /** `ITalentOption.key`: o slug do geral, ou `classe:slug` no de classe. */
  key: string;
  /** Nível do personagem em que foi tomado. */
  level: number;
  /**
   * De onde vem, quando não é a tabela da classe: `race` = concedido pela raça
   * na criação; `list` = escolhido numa lista de classe (ex.: Arcanas
   * Cavalheirescas). Nenhum ocupa vaga de marco nem conta como "acima do
   * limite".
   */
  source?: 'race' | 'list';
  /** Cópia do nome, para a ficha ler sem catálogo se o talento sumir dele. */
  name: string;

  // ── Derivados na leitura, nunca gravados ──
  scope?: 'general' | 'class';
  category?: string;
  prerequisites?: string;
  description?: string;
  group?: string;
  stackable?: boolean;
  /** O talento não está mais no catálogo: só nome e nível são conhecidos. */
  orphan?: boolean;
}

export interface ITalentMilestone {
  level: number;
  use: 'attribute' | 'talent';
}

/**
 * Os marcos de talento da classe ligada, resolvidos na leitura.
 *
 * `general` são os níveis em que a tabela diz "+2 em um atributo ou … ou um
 * Talento" (geral OU da própria classe); `classOnly`, os níveis em que a classe
 * concede por si um talento só dela ("Talentos de Necromancia" no nível 2).
 * Há um item por vaga, então dois talentos de classe no mesmo nível repetem o
 * número.
 */
export interface ITalentSlots {
  general: number[];
  classOnly: number[];
  /** Vagas "Habilidade de Arquétipo ou Talento"; `scope` diz de onde sai o talento. */
  branch?: { level: number; scope: 'any' | 'class' }[];
  className?: string;
}

// ============================================================
// Interface Principal — ICitizen
// ============================================================

/** O que a staff põe na conta da CA (lib/combatMath.ts). */
export interface ICitizenCombat extends ICombat {
  /** Ajustes da staff somados à CA calculada; o motivo é público. */
  acAdjustments?: IAcAdjustment[];
  /** CA fixada pela staff: vence o cálculo. */
  acOverride?: IAcAdjustment | null;
  /** A staff confirmou "usar o cálculo": some o aviso "a ficha dizia N". */
  acLegacyAck?: boolean;
}

export default interface ICitizen extends ICreature {
  combat?: ICitizenCombat;
  // ── Identidade ──
  race: string;
  gender: string;
  /**
   * Sexo do personagem ('M' ou 'F'), separado do texto livre `gender`. Só a
   * disponibilidade de sub-raça por sexo (Fadas) lê isto, como aviso.
   */
  sex?: 'M' | 'F';
  class: string;
  age?: string;
  height?: string; // altura em metros, ex: "1.75m"
  family?: string;
  kingdom?: string;
  clan?: string;
  deity?: string; // adoração / deus seguido

  // ── Progressão ──
  level?: number;
  experience?: IExperience;

  // ── Recursos Principais ──
  chi?: IChi;
  proficiencyBonus?: number;

  // ── Atributos com breakdown (Valor / +Raça / +Classe / Total / Mod) ──
  playerStats?: IPlayerStats;

  // ── Habilidades (classe, raciais, antecedente) ──
  abilities?: ICitizenAbility[];

  // ── Profissões ──
  professions?: IProfession[];

  // ── Conjuração (foco em jogador) ──
  /**
   * Classe do personagem no códice. O campo `class` continua existindo e passa
   * a ser o nome desnormalizado da classe ligada — a ficha mostra só o nome, e
   * desnormalizar evita resolver a referência em toda leitura.
   */
  classId?: string;

  playerSpellcasting?: IPlayerSpellcasting;

  /** A escolha de arquétipo. Só faz sentido com `classId`. */
  archetype?: ICitizenArchetype;

  /**
   * Raça do personagem no códice (`db/races`). Como `classId`: o campo `race`
   * continua sendo o nome desnormalizado, e as habilidades raciais saem da
   * raça na leitura (services/raceTraits.service.ts), nunca gravadas.
   */
  raceId?: string;
  /** A escolha dentro da raça. Só faz sentido com `raceId`. */
  raceChoice?: ICitizenRaceChoice;
  /** Derivado na leitura a partir de `raceId`/`raceChoice`; nunca gravado. */
  lineage?: IPlayerLineage;

  /** Os talentos escolhidos. Só `key`/`level`/`name` são gravados. */
  talents?: ICitizenTalent[];
  /** Derivado na leitura a partir da tabela da classe; nunca gravado. */
  talentSlots?: ITalentSlots;
  /**
   * Talentos concedidos por classe, características, arquétipo, listas e raça.
   * Derivado na leitura (`lib/grantedTalents.ts`); nunca gravado, fora de
   * `talents` e das vagas.
   */
  grantedTalents?: IGrantedTalent[];
  /** Concessões sem resposta ainda (lista, categoria, texto livre). Derivado. */
  pendingGrants?: IPendingGrant[];
  /** Características com escolha já ganhas e sem resposta. Derivado; nunca gravado. */
  pendingFeaturePicks?: IPendingFeaturePick[];
  /**
   * O que foi feito com cada marco geral. Gravado: a ficha não tem como saber
   * se um "+2 em um atributo ou um Talento" foi para atributos ou talento.
   */
  talentMilestones?: ITalentMilestone[];
  /**
   * Gravado: a ficha não sabe para qual ramo foi a vaga "Habilidade de
   * Arquétipo ou Talento". Sem registro = a decidir.
   */
  archetypeOrTalent?: IArchetypeBranch[];

  // ── Equipamento (slots + mochila + moedas) ──
  equipment?: IEquipment;
  /**
   * Derivado na leitura: os `itemId` de cópias da ficha que já não estão no
   * catálogo (a cópia continua completa; é só a marca "fora do catálogo").
   */
  itemsGone?: string[];
  /**
   * Derivado na leitura: as regras de CA da classe (e do arquétipo) no nível
   * da ficha. Fica no topo, nunca em `combat`, que o cliente reenvia inteiro.
   */
  acRules?: IAcClassRule[];

  // ── Aparência e História ──
  appearance?: string;
  backstory?: string;

  /**
   * Preferências de narração que a pessoa quer que o mestre respeite: tom,
   * temas que ela gosta e temas que não podem aparecer. É texto livre e longo,
   * fora da ficha em si — por isso a ficha o exibe num modal, não no corpo.
   */
  narrationStyle?: string;
}
