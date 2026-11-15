const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/**
 * O nível de personagem que o pré-requisito pede, ou 0 se não pede nenhum.
 *
 * Só "Nível N" e "<Classe> N" contam: "Nível de Conjurador 2" é outra grandeza
 * e a ficha não a sabe. Um talento que pede um nível acima do personagem aparece travado
 * (`lib/talentLock.ts`); pré-requisito em texto livre só avisa.
 */
export const requiredLevel = (
  prereq?: string,
  className?: string | readonly string[]
): number => {
  if (!prereq) return 0;
  const text = normalize(prereq);
  const names = (
    Array.isArray(className) ? className : className ? [className] : []
  )
    .map((n) => normalize(n))
    .filter(Boolean);
  let best = 0;
  const generic = text.match(
    /\bnivel(?!\s+de\s+(?:conjurador|classe))\s+(?:de\s+personagem\s+)?(\d+)/
  );
  if (generic) best = Number(generic[1]);
  for (const own of names) {
    const escaped = own.replace(/[^a-z0-9 ]/g, '\\$&');
    // "Atirador 4", "Geomante 8º nível" e "8º nível de Geomante".
    const m =
      text.match(new RegExp(`\\b${escaped}\\s+(\\d+)`)) ??
      text.match(
        new RegExp(`(\\d+)\\s*[ºo°]?\\s*nivel\\s+de\\s+${escaped}\\b`)
      );
    if (m) best = Math.max(best, Number(m[1]));
  }
  return best;
};
