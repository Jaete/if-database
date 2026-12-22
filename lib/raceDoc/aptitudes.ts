export function bonusItems(text: string): { fixed: string[]; free: number[] } {
  const fixed: string[] = [];
  const free: number[] = [];
  for (const m of text.matchAll(/\+(\d+)\s*(FOR|DES|CON|INT|SAB|CAR)\b/g)) {
    fixed.push(`${m[2]}+${m[1]}`);
  }
  for (const m of text.matchAll(/\+(\d+)\s*(?:livre|à escolha)/gi)) {
    free.push(Number(m[1]));
  }
  return { fixed, free };
}

export const overrideOf = (fixed: string[], free: number[]) =>
  [...fixed, ...free.map((n) => `LIVRE+${n}`)].join(', ');

export function readableBonus(fixed: string[], free: number[]) {
  const items = [
    ...fixed.map((f) => {
      const [attr, n] = f.split('+');
      return `+${n} ${attr}`;
    }),
    ...free.map((n) => `+${n} à escolha`),
  ];
  return items.length <= 1
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

export const sumBonus = (fixed: string[], free: number[]) =>
  fixed.reduce((n, f) => n + Number(f.split('+')[1]), 0) +
  free.reduce((n, f) => n + f, 0);

/** "3 pontos de atributo, distribuídos livremente..." (Humanos). */
export const isFreeThree = (text: string) =>
  /\b3\s+pontos\b[\s\S]*?\bdistribu[ií]d[oa]s?\s+livremente/i.test(text);
