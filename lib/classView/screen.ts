/**
 * What the class screen derives from an `IClassView`: the flat repertoire, the
 * moment and cost buckets, accent-free search and the per-level gains. Pure, so
 * it runs on the server and in the browser.
 */
import { limitPeriod } from '../classDoc/limits';
import type { IClassView, IClassViewArchetype, IClassViewPower } from './types';

export const MAX_CLASS_LEVEL = 20;

export const PROFILE_AXES = [
  ['offense', 'Ofensividade', 'Ofe'],
  ['resistance', 'Resistência', 'Res'],
  ['control', 'Controle de campo', 'Con'],
  ['mobility', 'Mobilidade', 'Mob'],
  ['protection', 'Proteção de aliados', 'Pro'],
] as const;

export const MOMENTS = [
  ['padrao', 'Ação Padrão', 'No seu turno'],
  ['bonus', 'Ação Bônus', 'No seu turno'],
  ['completa', 'Ação Completa', 'Consome o turno inteiro'],
  ['reacao', 'Reação', 'Fora do seu turno, no gatilho'],
  ['junto', 'Junto de outra ação', 'Quando a condição acontece'],
  ['sempre', 'Sempre valendo', 'Passivas, evoluções e recursos'],
] as const;

export type TMoment = (typeof MOMENTS)[number][0];

export const COSTS = [
  ['zero', 'Sem custo', ''],
  ['pc', 'Gasta PC', ''],
  ['outro', 'Outro recurso', 'Fora do PC'],
] as const;

export type TCost = (typeof COSTS)[number][0];

export const momentOf = (type?: string): TMoment | undefined => {
  if (!type) return undefined;
  const t = type.toLowerCase();
  if (t.startsWith('ação bônus')) return 'bonus';
  if (t.startsWith('ação padrão')) return 'padrao';
  if (t.startsWith('ação completa')) return 'completa';
  if (t.startsWith('reação')) return 'reacao';
  if (/^(passiva|evolução|recurso|escolha)/.test(t)) return 'sempre';
  return 'junto';
};

export const costKindOf = (cost?: string): TCost => {
  if (!cost || /^0 PC/.test(cost)) return 'zero';
  return /\bPC\b/.test(cost) ? 'pc' : 'outro';
};

export const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const words = (query: string) => norm(query).split(/\s+/).filter(Boolean);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every word must be there; short words only as whole words. */
export const matcher = (query: string) => {
  const tests = words(query).map((word) =>
    word.length < 4
      ? new RegExp(`(^|[^a-z0-9])${escapeRe(word)}($|[^a-z0-9])`)
      : new RegExp(escapeRe(word))
  );
  return (haystack: string) => tests.every((re) => re.test(haystack));
};

/** The text split in `[chunk, isHit]` pairs, matching without accents. */
export function highlight(text: string, query: string): [string, boolean][] {
  const list = words(query).filter((w) => w.length > 1);
  if (!list.length) return [[text, false]];
  const chars = [...text];
  let flat = '';
  const map: number[] = [];
  chars.forEach((char, i) => {
    for (const piece of norm(char)) {
      flat += piece;
      map.push(i);
    }
  });
  const hit = new Set<number>();
  for (const word of list) {
    let i = -1;
    while ((i = flat.indexOf(word, i + 1)) > -1) {
      const whole =
        !/[a-z0-9]/.test(flat[i - 1] ?? ' ') &&
        !/[a-z0-9]/.test(flat[i + word.length] ?? ' ');
      if (word.length < 4 && !whole) continue;
      for (let j = i; j < i + word.length; j++) hit.add(map[j]);
    }
  }
  const out: [string, boolean][] = [];
  chars.forEach((char, i) => {
    const on = hit.has(i);
    const last = out[out.length - 1];
    if (last && last[1] === on) last[0] += char;
    else out.push([char, on]);
  });
  return out;
}

/** The description as one line of plain text. */
export const plainText = (power: IClassViewPower) =>
  [
    power.description.replace(/\[\[tabela:\d+\]\]/g, ' '),
    ...power.tables.flatMap((t) => [t.head.join(' '), ...t.rows.flat()]),
  ]
    .join(' ')
    .replace(/(^|\n)\s*(-{1,4}|[*•])\s+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

/** The row's one line: the summary, or the text without its stat preamble. */
export const leadOf = (power: IClassViewPower) => {
  if (power.summary) return power.summary;
  const text = plainText(power)
    .replace(
      /^(?:Ação (?:Bônus|Padrão|Completa)|Reação|Passiva)(?: gratuita)?[,.;]\s*/,
      ''
    )
    .replace(/^(?:custo total )?\d+ (?:PC|Gil)(?: \([^)]*\))?[,.;]\s*/, '');
  return text ? text[0].toUpperCase() + text.slice(1) : '';
};

const times = (max: number) => (max === 1 ? 'uma vez' : `${max} vezes`);

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A limit of one part opens with the part, never as the ability's own. */
export const limitsText = (power: IClassViewPower) =>
  (power.limits ?? [])
    .map(({ max, per, label, reset, appliesTo, variations }) => {
      const base = `${times(max)} ${limitPeriod({ per, label })}`;
      const others = (variations ?? []).map((v) =>
        [
          [
            times(v.max),
            v.level ? `a partir do nível ${v.level}` : '',
            v.powerName ? `com ${v.powerName}` : '',
          ]
            .filter(Boolean)
            .join(' '),
          v.when,
        ]
          .filter(Boolean)
          .join(', ')
      );
      const text = appliesTo ? `${upper(appliesTo)}: ${base}` : upper(base);
      const notes = [...(reset ? [reset] : []), ...others];
      return notes.length ? `${text} (${notes.join('; ')})` : text;
    })
    .join('; ');

export interface IRepItem {
  /** Unique in the class: `scope.id`, also the reader's address. */
  key: string;
  /** Where it lives: `base`, `rule`, `gen`, `tal`, `a.<arch>`, `x.<arch>`, `s.<arch>`, `l.<list>`. */
  scope: string;
  /** Position in the view array it came from (what the editors address). */
  index: number;
  tab: string;
  power: IClassViewPower;
  archetype?: IClassViewArchetype;
  /** 0 when the source has none. */
  level: number;
  moment?: TMoment;
  cost: TCost;
  from: string;
  haystack: string;
  lead: string;
}

export function repertoireOf(view: IClassView): IRepItem[] {
  const out: IRepItem[] = [];
  const add = (
    list: IClassViewPower[],
    scope: string,
    tab: string,
    from: string,
    archetype?: IClassViewArchetype
  ) =>
    list.forEach((power, index) => {
      out.push({
        key: `${scope}.${power.id}`,
        scope,
        index,
        tab,
        power,
        archetype,
        level: power.level ?? 0,
        moment: momentOf(power.actionType),
        cost: costKindOf(power.cost),
        from,
        haystack: norm(
          [
            power.name,
            from,
            power.group ?? '',
            power.tags.join(' '),
            power.actionType ?? '',
            power.cost ?? '',
            power.requirements.join(' '),
            power.summary ?? '',
            plainText(power),
          ].join(' ')
        ),
        lead: leadOf(power),
      });
    });

  add(view.abilities, 'base', 'base', 'Classe');
  add(view.rules, 'rule', 'base', 'Regra da classe');
  for (const a of view.archetypes) {
    add(a.abilities, `a.${a.id}`, 'arq', a.name, a);
    add(a.sharedRules, `s.${a.id}`, 'arq', a.name, a);
    add(a.techniques, `x.${a.id}`, 'tec', a.name, a);
  }
  add(view.techniques, 'gen', 'tec', 'Técnica geral');
  add(view.talents, 'tal', 'tal', 'Talento da classe');
  for (const list of view.lists) {
    add(list.items, `l.${list.id}`, `l.${list.id}`, list.name);
  }
  return out;
}

/** Tab order and labels; a tab with nothing in it is left to the caller. */
export function tabsOf(view: IClassView): { id: string; label: string }[] {
  return [
    {
      id: 'base',
      label: view.edition === 2 ? 'Habilidades-base' : 'Características',
    },
    { id: 'arq', label: 'De arquétipo' },
    { id: 'tec', label: 'Técnicas' },
    { id: 'tal', label: 'Talentos da classe' },
    ...view.lists
      .filter((l) => l.kind !== 'relacao')
      .map((l) => ({ id: `l.${l.id}`, label: l.name })),
  ];
}

export const isMagicClass = (view: IClassView) =>
  !!view.spellcastingAbility || view.progression.some((l) => !!l.magic);

/** Technique slots and universal picks accumulated up to a level. */
export function totalsUntil(view: IClassView, level: number) {
  const rows = view.progression.filter((l) => l.level <= level);
  return {
    proficiency: rows.at(-1)?.proficiencyBonus,
    techniques: rows.reduce((sum, l) => sum + l.techniquePicks, 0),
    talents: rows.reduce(
      (sum, l) => sum + l.talents.general + l.talents.classOnly,
      0
    ),
  };
}
