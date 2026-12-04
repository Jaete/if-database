/**
 * Leitura pura do pré-requisito que o parser do fórum deixou colado no texto de
 * um talento ou de um item de lista da classe. Mora em `lib/` porque o importador
 * (um service) e os scripts de curadoria usam a mesma regra, e um service não
 * importa de `scripts/`.
 */

/**
 * "Pré-requisitos: X" / "Pré-requisito: X" no começo da descrição. Tolera
 * acento, caixa e espaço em volta do hífen e do ":". O valor vai só até o fim
 * da linha: no banco o cabeçalho termina em "\n" e o corpo começa na linha de
 * baixo, sem linha em branco entre os dois (conferido na dragoon, 38/38). Por
 * isso o `[^\n]` não pode engolir a linha seguinte.
 */
const HEADER =
  /^[ \t]*pr[eé]-?[ \t]*requisitos?[ \t]*:[ \t]*([^\n]*?)[ \t]*(?:\r?\n|$)/i;

/** Qualquer menção de cabeçalho, para achar o que ficou de fora do padrão. */
export const PREREQ_LIKE = /pr[eé]-?[ \t]*requisitos?[ \t]*:/i;

/** Valor que quer dizer "sem pré-requisito". Só o travessão sozinho conta. */
const NO_REQUIREMENT = /^[—–-]$/;

/**
 * Cabeçalho no começo da descrição. `rest` é o corpo sem o cabeçalho e sem as
 * linhas em branco que sobrariam no começo. `null` quando não há cabeçalho
 * reconhecível: valor vazio, ou descrição que é só o cabeçalho (nesse caso não
 * apagamos o texto inteiro, e o talento cai em "fora do padrão").
 */
export function splitRequirementHeader(
  description: string
):
  | { kind: 'requirement'; requirement: string; rest: string }
  | { kind: 'none'; rest: string }
  | null {
  const m = HEADER.exec(description);
  if (!m) return null;
  const value = m[1].trim();
  if (!value) return null;
  const rest = description.slice(m[0].length).replace(/^\s+/, '');
  if (!rest) return null;
  if (NO_REQUIREMENT.test(value)) return { kind: 'none', rest };
  return { kind: 'requirement', requirement: value, rest };
}

/** Monge, técnicas blitz: "– Requisito: Monge 6 – texto". */
const BLITZ = /^\s*[–—-]\s*Requisitos?\s*:\s*(.+?)\s*[–—]\s+/i;

/** Monge, fúria: "— Berserker 8, Postura Precisa — texto". */
const DASHED = /^\s*[—–]\s*([^—–.\n]{1,80}?)\s*[—–]\s+/;

/** Prefixo de árvore do fórum: "└- ", "└–– ", "├ ". */
const TREE_PREFIX = /^[└├│]+[\s\-–—]*/;

export interface ICatalogItemLike {
  name: string;
  description?: string;
  requirement?: string;
}

export interface ICatalogSplitChange {
  before: string;
  name: string;
  /** Ausente quando o cabeçalho é travessão: não há pré-requisito. */
  requirement?: string;
  /** O nome perdeu o prefixo de árvore. */
  cleanedName: boolean;
  /** Um cabeçalho saiu da descrição. */
  headerRemoved: boolean;
}

export interface ICatalogSplitResult<T extends ICatalogItemLike> {
  /** Cópia com as mudanças; o próprio objeto quando nada mudou. */
  item: T;
  change?: ICatalogSplitChange;
  skipped?: string;
  leftover?: string;
}

/** Nome sem o prefixo de árvore; só mexe em nome que começa com caractere de caixa. */
export function cleanTreeName(name: string): string {
  if (!TREE_PREFIX.test(name)) return name;
  return name.replace(TREE_PREFIX, '').trim() || name;
}

const fold = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Lê o pré-requisito do COMEÇO da descrição de um item de lista, nos três
 * formatos: cabeçalho "Pré-requisito: X", "– Requisito: Monge 6 – texto" e
 * "— X — texto" (este só quando o miolo tem número ou nome da lista, via
 * `knownNames`). Fonte única: o split (curadoria) e a leitura em tempo de
 * execução chamam esta função, então não divergem. `rest` é a descrição sem o
 * cabeçalho; `headerRemoved` diz se havia um. Travessão sozinho = sem requisito.
 */
export function extractCatalogRequirement(
  description: string,
  knownNames: readonly string[] = []
): { requirement?: string; rest?: string; headerRemoved: boolean } {
  const header = splitRequirementHeader(description);
  if (header) {
    return {
      requirement:
        header.kind === 'requirement' ? header.requirement : undefined,
      rest: header.rest,
      headerRemoved: true,
    };
  }
  const blitz = BLITZ.exec(description);
  if (blitz) {
    return {
      requirement: blitz[1].trim() || undefined,
      rest: description.slice(blitz[0].length),
      headerRemoved: true,
    };
  }
  const dashed = DASHED.exec(description);
  if (dashed) {
    const mid = dashed[1].trim();
    const foldedMid = fold(mid);
    const looksLikeRequirement =
      /\d/.test(mid) ||
      knownNames.some((n) => {
        const clean = fold(cleanTreeName(n));
        return clean.length > 0 && foldedMid.includes(clean);
      });
    if (looksLikeRequirement) {
      return {
        requirement: mid,
        rest: description.slice(dashed[0].length),
        headerRemoved: true,
      };
    }
  }
  return { headerRemoved: false };
}

/**
 * Tira o pré-requisito do começo da descrição de um item de lista e o põe em
 * `requirement`; limpa o prefixo de árvore do nome. `knownNames` (nomes dos
 * itens da lista) ajuda a reconhecer o formato "— X —" sem dígito.
 */
export function splitCatalogItem<T extends ICatalogItemLike>(
  item: T,
  knownNames: string[] = []
): ICatalogSplitResult<T> {
  const name = cleanTreeName(item.name);
  const cleanedName = name !== item.name;
  const description = item.description ?? '';

  const { requirement, rest, headerRemoved } = extractCatalogRequirement(
    description,
    knownNames
  );

  if (!headerRemoved && PREREQ_LIKE.test(description)) {
    // Cabeçalho que não casou (valor vazio, só o cabeçalho, no fim do texto).
    // O nome ainda é limpo, mas o item entra no relatório.
    const leftover = `"${name}" → "${description.slice(0, 80)}"`;
    if (!cleanedName) return { item, leftover };
    return {
      item: { ...item, name },
      change: { before: item.name, name, cleanedName, headerRemoved },
      leftover,
    };
  }

  if (!cleanedName && !headerRemoved) return { item };

  // Já existe `requirement` diferente? É dado curado à mão: não sobrescrever
  // (o nome ainda perde o prefixo de árvore, e só isso).
  if (
    requirement &&
    item.requirement &&
    item.requirement.trim() !== requirement
  ) {
    const skipped = `"${item.name}" já tem requirement "${item.requirement}"`;
    if (!cleanedName) return { item, skipped };
    return {
      item: { ...item, name },
      change: {
        before: item.name,
        name,
        cleanedName,
        headerRemoved: false,
      },
      skipped,
    };
  }

  const next: T = { ...item, name };
  if (requirement) next.requirement = requirement;
  if (headerRemoved) next.description = rest;

  return {
    item: next,
    change: {
      before: item.name,
      name,
      requirement,
      cleanedName,
      headerRemoved,
    },
  };
}
