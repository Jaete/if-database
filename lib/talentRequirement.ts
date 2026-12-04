import { requiredLevel } from './talentPrerequisite';

interface ITalentLike {
  level?: number | null;
  requirement?: string | null;
  description?: string | null;
}

/**
 * O texto do pré-requisito de um talento de classe.
 *
 * O campo `requirement` (o que vinha depois de "– Requer ") vence. Sem ele, vale
 * a linha "Pré-requisito(s): …" que alguns tópicos deixam dentro da descrição
 * (Atirador, Geomante, Clérigo…). "—" e vazio = sem requisito. Só se lê a
 * linha com os dois-pontos: "pré-requisitos." solto numa frase não é um.
 */
export function talentRequirementText(talent: ITalentLike): string | undefined {
  const stored = talent.requirement?.trim();
  if (stored) return stored;
  // "Pré-requisitos: …" numa linha, ou "(Pré-requisito: …)" entre parênteses.
  const line = (talent.description ?? '').match(
    /(\()?pr[eé]-?requisitos?[ \t]*:[ \t]*([^\n]+)/i
  );
  const raw = line?.[2] ?? '';
  const text = (line?.[1] ? raw.split(')')[0] : raw)
    .trim()
    .replace(/[\s.;)]+$/, '');
  return text && !/^[\s–—-]+$/.test(text) ? text : undefined;
}

/**
 * O nível de classe que o talento exige, ou 0. O campo `level` gravado vence;
 * sem ele, lê-se o pré-requisito ("Atirador 4", "Atirador nível 4", "nível 4 de
 * Atirador", "Atirador 8, talento X"). Derivado na leitura, nunca gravado.
 * `names` = o nome da classe e seus apelidos ("Ladrão" escreve "Ladino 8").
 */
export function talentRequiredLevel(
  talent: ITalentLike,
  names: string | readonly string[]
): number {
  if (typeof talent.level === 'number' && talent.level > 0) return talent.level;
  return requiredLevel(talentRequirementText(talent), names);
}

/**
 * O nível que uma opção do catálogo exige: o já resolvido, ou o lido do
 * pré-requisito (os gerais, que não têm campo de nível).
 */
export const optionRequiredLevel = (
  option: { prerequisites?: string; requiredLevel?: number },
  className?: string
): number =>
  option.requiredLevel ?? requiredLevel(option.prerequisites, className);

/** Como o texto dos tópicos chama a classe quando não é pelo nome dela. */
const CLASS_NAME_ALIASES: Record<string, readonly string[]> = {
  ladrao: ['Ladino'],
  dancarino: ['Dançarina'],
};

/** O nome da classe, os apelidos gravados e os de `CLASS_NAME_ALIASES`. */
export const classNameVariants = (
  name: string,
  aliases: readonly string[] = []
): string[] => {
  const key = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return [name, ...aliases, ...(CLASS_NAME_ALIASES[key] ?? [])].filter(Boolean);
};
