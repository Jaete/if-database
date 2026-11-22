/**
 * Lista colada dentro do texto de uma habilidade ("Nome: descrição" um item por
 * parágrafo, o pré-requisito DEPOIS do texto): as Árvores de Talento e as
 * Arcanas Cavalheirescas do cavaleiro. Puro, sem banco: o script de curadoria
 * e o teste usam a mesma regra.
 */

export interface IInlineItem {
  name: string;
  /** Texto do item, sem a linha de pré-requisito nem a de Requisito de Arma. */
  description: string;
  /** O que a linha "Pré-requisito(s):" dizia, quando havia. */
  requirement?: string;
}

export interface IInlineSplit {
  /** O que vem antes do primeiro item (parágrafo de abertura, títulos). */
  intro: string;
  /** Na ordem em que aparecem no texto. */
  items: IInlineItem[];
  /** Nomes pedidos que não começam nenhuma linha do texto. */
  missing: string[];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PREREQ_LINE = /^[ \t]*pr[eé]-?requisitos?[ \t]*:[ \t]*(.*?)[ \t]*$/i;
const WEAPON_LINE = /^[ \t]*requisito de arma\b.*$/i;

/** Corta o texto nas linhas "Nome:" dos nomes conhecidos. */
export function splitInlineList(
  text: string,
  names: readonly string[]
): IInlineSplit {
  const found: { name: string; start: number; bodyStart: number }[] = [];
  const missing: string[] = [];
  for (const name of names) {
    const re = new RegExp(`(?:^|\\n)([ \\t]*)${escapeRe(name)}[ \\t]*:`);
    const m = re.exec(text);
    if (!m) {
      missing.push(name);
      continue;
    }
    const start = m.index + (m[0].startsWith('\n') ? 1 : 0);
    found.push({ name, start, bodyStart: m.index + m[0].length });
  }
  found.sort((a, b) => a.start - b.start);

  const items = found.map((f, i) => {
    const end = i + 1 < found.length ? found[i + 1].start : text.length;
    const lines = text
      .slice(f.bodyStart, end)
      .split('\n')
      .filter((l) => !WEAPON_LINE.test(l));
    let requirement: string | undefined;
    // O pré-requisito vem no fim, com ou sem linha em branco antes.
    for (;;) {
      while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
        lines.pop();
      }
      const last = lines[lines.length - 1];
      const m = last === undefined ? null : PREREQ_LINE.exec(last);
      if (!m) break;
      requirement = m[1].replace(/\.$/, '').trim() || requirement;
      lines.pop();
    }
    return {
      name: f.name,
      description: lines.join('\n').trim(),
      ...(requirement ? { requirement } : {}),
    };
  });

  const intro = found.length > 0 ? text.slice(0, found[0].start) : text;
  return { intro: intro.trimEnd(), items, missing };
}
