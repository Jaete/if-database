/**
 * Talentos CONCEDIDOS: o que uma origem (talento de classe, característica,
 * característica de arquétipo, item de lista de escolha, talento geral ou raça)
 * dá como talento bônus. Só os tipos e as chaves de origem; a leitura do texto
 * mora em `talentGrantParse.ts`. Puro: sem banco, sem React.
 */

/** O que a concessão entrega. */
export type GrantTarget =
  /** "recebe X e Y como talentos bônus": todos, sem escolha. */
  | { kind: 'named'; names: string[] }
  /**
   * "um dos seguintes talentos: A, B, C": o jogador escolhe um. `includeFrom`
   * soma as escolhas de outras origens: "previous:1" = a habilidade anterior,
   * "previous:2" = a anterior a essa.
   */
  | { kind: 'oneOf'; names: string[]; includeFrom?: string[] }
  /** "um talento de combate bônus": qualquer talento da categoria. */
  | { kind: 'category'; category: string }
  /**
   * "um talento que o liste / exija X como pré-requisito". `orSelf`: o próprio X
   * também serve ("X ou um talento que o liste como pré-requisito").
   */
  | { kind: 'requires'; name: string; orSelf?: boolean }
  /** "talento de Cavaleiro", "três talentos de guerreiro". */
  | { kind: 'classList'; classSlug: string }
  /** Descrito em texto, sem lista no catálogo ("talento de maestria de item"). */
  | { kind: 'free'; label: string };

export interface ITalentGrant {
  /** Estável dentro da origem: "g1", "g2"… na ordem do texto. */
  id: string;
  target: GrantTarget;
  /** Quantos talentos; ausente = 1. */
  count?: number;
  /** Níveis em que a concessão vale; ausente = o nível da própria origem. */
  levels?: number[];
  /** true = "mesmo que não atenda aos pré-requisitos"; false = "deve atender". */
  ignorePrerequisites?: boolean;
  /** "é tratado como se tivesse": conta como possuir, sem ocupar um espaço. */
  treatAs?: boolean;
  /** "tratando seu nível de personagem como seu BBA". */
  levelAsBab?: boolean;
  /** O que vale quando o personagem já possui o talento concedido. */
  fallback?: GrantTarget;
  detailLabel?: string;
  /** Condição de armadura ou arma, ou outra observação do texto. */
  note?: string;
  /** O que ganha ao escolher a origem de novo ("esse talento novamente para…"). */
  onRepeat?: GrantTarget;
}

/**
 * De onde a concessão vem, como texto estável:
 *   talent:<classSlug>:<talentKey>
 *   feature:<classSlug>:<featureKey>
 *   arch:<classSlug>/<archSlug>:<featureKey>
 *   cat:<classSlug>/<catalogSlug>:<itemSlug>
 *   general:<slug>
 */
export type GrantSourceRef = string;

export const talentSourceRef = (classSlug: string, talentKey: string) =>
  `talent:${classSlug}:${talentKey}`;
export const featureSourceRef = (classSlug: string, featureKey: string) =>
  `feature:${classSlug}:${featureKey}`;
export const archSourceRef = (
  classSlug: string,
  archSlug: string,
  featureKey: string
) => `arch:${classSlug}/${archSlug}:${featureKey}`;
export const catalogSourceRef = (
  classSlug: string,
  catalogSlug: string,
  itemSlug: string
) => `cat:${classSlug}/${catalogSlug}:${itemSlug}`;
export const generalSourceRef = (slug: string) => `general:${slug}`;
