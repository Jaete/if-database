import { Document } from 'mongoose';

/**
 * Raças lidas dos tópicos de /f27-racas.
 *
 * `IRaceData` é o que o parser (`services/raceTopic.service.ts`) devolve;
 * `IRace` é o documento gravado (`db/races/schema.ts`).
 */

/**
 * Uma imagem da raça ou da sub-raça.
 *
 * `focus` é o ponto que o recorte preserva — o `object-position` do CSS,
 * ex.: "70% 30%". A mesma arte vira card em retrato, hero em paisagem e
 * faixa estreita na sub-raça, e cada recorte corta um pedaço diferente; sem
 * o foco, a figura principal some em algum deles. Ausente = centro.
 */
export interface IRaceImage {
  url: string;
  focus?: string;
}

/** Uma habilidade racial — "**Super Salto:** Por possuirem pernas...". */
export interface IRaceTraitMeta {
  type?: string;
  usage?: string;
  action?: string;
  range?: string;
  duration?: string;
  choice?: string;
  condition?: string;
  /** Nome da habilidade herdada da raça que esta substitui. */
  replaces?: string;
  /** 'pending' = regra ainda não fechada nos documentos 2.0. */
  status?: 'pending';
  /** Free-text remark; labeled "Rótulo: valor" pairs go to `extra`. */
  note?: string;
  /** Metadata pairs with no typed field (CD, Resistência...), in document order. */
  extra?: { label: string; value: string }[];
}

/** Tabela de uma habilidade (ex.: elementos das linhagens dracônicas). */
export interface IRaceTraitTable {
  head: string[];
  rows: string[][];
}

export interface IRaceTrait {
  name: string;
  description: string;
  meta?: IRaceTraitMeta;
  table?: IRaceTraitTable;
  /**
   * Opções de uma habilidade que manda escolher uma entre várias. Ex.:
   * "Chamado da Constelação" do Elfo Estelar, que termina em "escolha uma das
   * opções:" e lista "Guia das Estrelas" e "Luz Cintilante" logo abaixo.
   */
  options?: IRaceTrait[];
}

/**
 * O que raça e sub-raça têm em comum.
 *
 * Na sub-raça, um campo preenchido SOBRESCREVE o da raça (o Deslocamento do
 * Fornbardun, a Tendência dos Pixies) e um campo vazio herda. O incremento de
 * atributo é a exceção que só a leitura resolve: nos Yokais a sub-raça SOMA ao
 * da raça; nos Elfos a raça dá Destreza e cada variante soma outro atributo.
 * Por isso o texto fica como está, sem tentar calcular o total.
 */
export interface IRaceProfile {
  /** Acesso 2.0: convencional, restrito ou exclusivo. */
  access?: 'convencional' | 'restrito' | 'exclusivo';
  /** Raridade livre: Comum, Rara, Única, Variável conforme a sub-raça... */
  rarity?: string;
  /**
   * Quem detém o acesso exclusivo ("Lycaris Vontor"). Só vale com
   * `access: 'exclusivo'`; ausente, a leitura cai no fato "Acesso".
   */
  exclusiveOf?: string;
  /** Subtítulo, ex.: "Os Anões das Grandes Forjas". */
  epithet?: string;
  /** Nome histórico, ex.: "Infantaria". */
  aka?: string;
  height?: string;
  maturity?: string;
  longevity?: string;
  /** Campos únicos de uma raça (Pigmentação, Adaptação natural...). */
  facts?: { label: string; value: string }[];
  /**
   * Disponibilidade por sexo na criação. Regra geral, não proibição: a ficha
   * mostra um aviso recomendado e o narrador libera exceções com boa história.
   */
  availability?: { sex?: 'M' | 'F'; note?: string };
  /**
   * Sugestões de "Linhagem familiar" (Golden Retriever, Bisão, Cerejeira...).
   * Só inspiram o jogador: o campo da ficha é texto livre.
   */
  familyLineExamples?: string[];
  /** "Origens e História" na raça, "História" na sub-raça. */
  history?: string;
  /** "Comportamento Geral". */
  behavior?: string;
  /** "Características Físicas". */
  physical?: string;

  /** "Incremento no Valor de Habilidade" / "Aumento no Valor de Atributo". */
  abilityScoreIncrease?: string;
  /** Correção da staff: `CON+2, FOR+1, LIVRE+1`. Vale no lugar do texto. */
  abilityBonusOverride?: string;
  /** O que a raça concede na criação: `pericias:1=Nome, talentos:1, idiomas:1, versatil:1`. */
  creationGrants?: string;
  age?: string;
  /** "Tendência". */
  alignment?: string;
  size?: string;
  /** "Deslocamento". */
  speed?: string;
  languages?: string;
  /** Idiomas separados por vírgula; vale no lugar da leitura de `languages`. */
  languagesOverride?: string;

  traits: IRaceTrait[];
  /** Texto solto que não pertence a nenhum campo — introduções de seção. */
  notes?: string[];
}

/**
 * Uma regra de escolha da raça mista (Mestiço).
 *
 * - `hybridHeritage` ("Herança Híbrida"): gaste até `points` pontos em
 *   habilidades das raças de origem.
 * - `dominantBlood` ("Sangue Forte"): escolha a raça de origem dominante, que
 *   concede de graça as habilidades compartilhadas dela.
 *
 * `name` e `description` são o texto do tópico, para a página da raça
 * mostrar a regra como o fórum escreve.
 */
export interface IRaceChoiceRule {
  kind: 'hybridHeritage' | 'dominantBlood';
  name: string;
  description: string;
  /** Hybrid heritage budget; without it players cannot pick the mixed race. */
  points?: number;
}

export interface ISubrace extends IRaceProfile {
  name: string;
  slug: string;
  /**
   * O cabeçalho que agrupa a sub-raça, quando o tópico tem mais de um grupo.
   * Só os Yokais têm: "Sub-raças de Yokai" (Caninos, Felinos, Equinos,
   * Bovinos) e depois outro "Sub-raças" (Nagascale, Aquavista).
   */
  group?: string;
  image?: IRaceImage;
  /** Ícone próprio nos losangos; ausente = o da raça. Só em sub-raças. */
  crest?: string;
}

/** Evolução de uma raça (ex.: Elfo Estelar). Fora do seletor da ficha. */
export interface IEvolution extends ISubrace {
  origin?: string;
}

/** Linhagem dracônica. */
export interface IRaceLineage {
  /** Identificador estável (o que a ficha grava); renomear não o muda. */
  slug: string;
  name: string;
  element: string;
  color: string;
}

export interface IRaceData extends IRaceProfile {
  name: string;
  slug: string;
  /** "[Raça única]" no título do tópico. */
  unique: boolean;
  /**
   * A frase de apresentação no topo da página da raça. Escrita na edição;
   * o tópico não tem esse campo. Vazio = o topo usa o primeiro parágrafo
   * de `history`.
   */
  summary?: string;
  /**
   * A primeira é a capa — fundo do card na listagem e do hero no detalhe; as
   * outras, a galeria. Fora as imagens que pertencem a uma sub-raça.
   */
  images: IRaceImage[];
  /**
   * Ícone do brasão: um recorte próprio para caber no losango, separado da
   * capa. O da raça vale para a família; a sub-raça pode ter o seu.
   * Ausente = a inicial.
   */
  crest?: string;
  /**
   * Habilidades da raça base que a própria raça diz NÃO passarem às
   * sub-raças — "Habilidades da raça base das Fadas (não se mistura com as
   * sub-raças)". Valem para quem é da raça sem escolher sub-raça.
   */
  baseOnlyTraits?: IRaceTrait[];
  subraces: ISubrace[];
  lineages?: IRaceLineage[];
  evolutions?: IEvolution[];
  /** true = cadastro dos documentos 2.0; reimport do fórum é proibido. */
  managed?: boolean;
  /**
   * Regras que o tópico escreve como habilidade mas que, na ficha, são uma
   * ESCOLHA — o personagem não ganha "Herança Híbrida", ganha as duas
   * habilidades que escolheu com ela. Hoje só o Mestiço tem. Ficam fora de
   * `traits` para a ficha nunca as conceder como habilidade.
   */
  choiceRules?: IRaceChoiceRule[];
  sourceUrl?: string;
  /**
   * O que o parser leu mas não soube encaixar. Serve para auditar o import:
   * uma raça com aviso precisa de olho humano antes de ir para o banco.
   */
  warnings: string[];
}

/** A sub-raça como a ficha a usa: o perfil sem os textos longos. */
export type ISubraceCatalogEntry = Pick<
  ISubrace,
  | 'name'
  | 'slug'
  | 'group'
  | 'image'
  | 'crest'
  | 'abilityScoreIncrease'
  | 'abilityBonusOverride'
  | 'creationGrants'
  | 'languagesOverride'
  | 'speed'
  | 'size'
  | 'languages'
  | 'traits'
  | 'availability'
  | 'familyLineExamples'
>;

/** A evolução no catálogo da ficha. */
export type IEvolutionCatalogEntry = Pick<
  IEvolution,
  | 'name'
  | 'slug'
  | 'access'
  | 'exclusiveOf'
  | 'abilityScoreIncrease'
  | 'abilityBonusOverride'
  | 'traits'
>;

/**
 * A raça como a ficha a usa: o que as habilidades, a placa de linhagem e o
 * seletor precisam, sem os textos longos (história, comportamento, aparência)
 * que só a página da raça mostra.
 */
export type IRaceCatalogEntry = Pick<
  IRaceData,
  | 'name'
  | 'slug'
  | 'unique'
  | 'images'
  | 'crest'
  | 'abilityScoreIncrease'
  | 'abilityBonusOverride'
  | 'creationGrants'
  | 'languagesOverride'
  | 'speed'
  | 'size'
  | 'languages'
  | 'traits'
  | 'baseOnlyTraits'
  | 'choiceRules'
  | 'access'
  | 'rarity'
  | 'managed'
  | 'lineages'
  | 'familyLineExamples'
> & {
  id: string;
  subraces: ISubraceCatalogEntry[];
  /**
   * As evoluções com o que a ficha precisa para resolver habilidades e
   * aptidões. Nada de texto longo nem condição de evolução: o que a página
   * pública da raça já mostra, e só.
   */
  evolutions: IEvolutionCatalogEntry[];
  /** Quem está com a raça única. Derivado do vínculo das fichas. */
  takenBy?: { name: string; slug: string };
};

/**
 * O documento gravado. Os avisos do parser não são gravados: eles servem
 * para auditar uma importação e voltam no resultado dela, não na raça.
 */
export interface IRace extends Omit<IRaceData, 'warnings'>, Document {
  importedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export default IRace;
