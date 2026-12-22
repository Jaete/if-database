import type { IRaceTrait, IRaceTraitMeta } from '../../db/races/race.d';
import { elementsOf, proseOf, type TElement } from './markdown';
import { clean, fold, noPeriod, upperFirst } from './text';
import type { TWarn } from './types';

const META_LINE = /^\*\*[^*]+?:\*\*/;

export function metaPairs(line: string): [string, string][] {
  const pairs: [string, string][] = [];
  const re = /\*\*([^*]+?):\*\*\s*([^*]*?)(?=\s*\*\*[^*]+?:\*\*|\s*$)/g;
  for (const m of line.matchAll(re)) {
    pairs.push([m[1].trim(), noPeriod(m[2])]);
  }
  return pairs;
}

const ACTION_WORD = /^(acao|reacao)/;

export function buildMeta(
  pairs: [string, string][],
  sharedNames: string[]
): IRaceTraitMeta | undefined {
  const meta: IRaceTraitMeta = {};
  const extra: { label: string; value: string }[] = [];
  let utilizacao: string | undefined;
  let frequencia: string | undefined;
  for (const [rawKey, rawValue] of pairs) {
    const key = fold(rawKey);
    const value = upperFirst(rawValue);
    if (!value) continue;
    if (key === 'tipo') meta.type = value;
    else if (key === 'utilizacao' || key === 'utilizacao da recuperacao')
      utilizacao = value;
    else if (key === 'frequencia') frequencia = value;
    else if (key === 'acao') meta.action = value;
    else if (['alcance', 'alcance de aplicacao', 'area'].includes(key))
      meta.range = value;
    else if (key === 'duracao') meta.duration = value;
    else if (key === 'escolha') {
      meta.choice = value;
      if (/pendente/i.test(value)) meta.status = 'pending';
    } else if (key === 'condicao') meta.condition = value;
    else if (key === 'desbloqueio') meta.condition = `Desbloqueio: ${value}`;
    else if (key === 'substitui') {
      const target = sharedNames.find((n) => fold(rawValue).includes(fold(n)));
      if (target) meta.replaces = target;
      else extra.push({ label: clean(rawKey), value });
    } else if (key === 'estado') {
      if (/pendente/i.test(value)) meta.status = 'pending';
      extra.push({ label: clean(rawKey), value });
    } else extra.push({ label: clean(rawKey), value });
  }
  if (frequencia) {
    meta.usage = frequencia;
    if (utilizacao && !meta.action) meta.action = utilizacao;
  } else if (utilizacao) {
    if (ACTION_WORD.test(fold(utilizacao)) && !meta.action)
      meta.action = utilizacao;
    else meta.usage = utilizacao;
  }
  if (extra.length) meta.extra = extra;
  return Object.keys(meta).length ? meta : undefined;
}

export function parseTrait(
  name: string,
  lines: string[],
  sharedNames: string[],
  warn: TWarn,
  pendingByName: ReadonlySet<string>,
  line?: number
): IRaceTrait {
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i += 1;
  const metaLines: string[] = [];
  if (i < lines.length && /^\*\*Tipo:\*\*/i.test(lines[i].trim())) {
    while (
      i < lines.length &&
      lines[i].trim() &&
      META_LINE.test(lines[i].trim())
    ) {
      metaLines.push(lines[i].trim());
      i += 1;
    }
  } else {
    warn(
      `A habilidade "${name}" não começa com a linha **Tipo:** (ex.: **Tipo:** Passiva.); ela ficará sem tipo.`,
      line
    );
  }
  const pairs = metaLines.flatMap(metaPairs);
  const built = buildMeta(pairs, sharedNames);
  // The docs defer these rules in prose (no "Estado" pair on the sheet).
  const meta = pendingByName.has(name)
    ? { ...built, status: 'pending' as const }
    : built;

  const elements = elementsOf(lines.slice(i));
  const firstOption = elements.findIndex((el) => el.t === 'h4');
  const body = firstOption === -1 ? elements : elements.slice(0, firstOption);
  const trait: IRaceTrait = { name, description: proseOf(body) };
  const tables = body.filter((el) => el.t === 'table');
  if (tables.length > 0 && tables[0].t === 'table')
    trait.table = tables[0].table;
  if (tables.length > 1)
    warn(
      `A habilidade "${name}" tem mais de uma tabela; só a primeira é usada.`,
      line
    );
  if (meta) trait.meta = meta;

  if (firstOption !== -1) {
    const options: IRaceTrait[] = [];
    const groups: { name: string; els: TElement[] }[] = [];
    for (const el of elements.slice(firstOption)) {
      if (el.t === 'h4') groups.push({ name: el.text, els: [] });
      else groups[groups.length - 1]?.els.push(el);
    }
    for (const group of groups) {
      const option: IRaceTrait = {
        name: group.name,
        description: proseOf(group.els),
      };
      const tables = group.els.filter((e) => e.t === 'table');
      if (tables[0]?.t === 'table') option.table = tables[0].table;
      if (tables.length > 1)
        warn(
          `A opção "${group.name}" da habilidade "${name}" tem mais de uma tabela; só a primeira é usada.`,
          line
        );
      options.push(option);
    }
    trait.options = options;
  }
  return trait;
}
