// The attribute totals of a staff edit. Pure.

import { ATTRIBUTE_CAP } from './levelUp';
import { modifierOf } from './stats';

const STAT_PARTS = [
  'base',
  'raceBonus',
  'classBonus',
  'evolutionBonus',
] as const;

// `total` e `modifier` de cada atributo são derivados de base + bônus. Recalcular
// aqui em vez de aceitar o que o cliente mandou evita que a ficha guarde um
// modificador que não corresponde aos valores exibidos ao lado dele.
//
// O corte em 20 da criação (`capped`) vale para o jogador. Quando a staff muda
// uma parcela do atributo, o que ela definiu é definitivo: o corte sai da ficha
// e nenhum recálculo posterior o recoloca. `stored` é a ficha como está hoje; o
// `capped` vem dela, nunca do cliente.
export function normalizeStats(
  data: Record<string, unknown>,
  stored: Record<string, unknown> | null
) {
  const stats = data.playerStats;
  if (!stats || typeof stats !== 'object') return;
  const storedStats = (stored?.playerStats ?? {}) as Record<
    string,
    Record<string, unknown> | undefined
  >;
  const lifted: Record<string, string> = {};

  for (const [key, detail] of Object.entries(
    stats as Record<string, unknown>
  )) {
    if (!detail || typeof detail !== 'object') continue;
    const attr = detail as Record<string, unknown>;
    const base = Number(attr.base);
    if (!Number.isFinite(base)) continue;

    const before = storedStats[key];
    const capped =
      !!before?.capped &&
      STAT_PARTS.every(
        (part) => (Number(attr[part]) || 0) === (Number(before[part]) || 0)
      );
    if (capped) attr.capped = true;
    else delete attr.capped;

    const sum = STAT_PARTS.reduce(
      (n, part) => n + (Number(attr[part]) || 0),
      0
    );
    const total = capped ? Math.min(sum, ATTRIBUTE_CAP) : sum;
    attr.total = total;
    attr.modifier = modifierOf(total);
    if (before?.capped && !capped) lifted[key] = String(total);
  }

  // O `stats` plano acompanha: o do cliente ainda pode trazer o valor cortado.
  if (Object.keys(lifted).length > 0) {
    data.stats = {
      ...((data.stats ?? stored?.stats) as Record<string, unknown> | undefined),
      ...lifted,
    };
  }
}
