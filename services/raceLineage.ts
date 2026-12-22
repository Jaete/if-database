import type {
  ICitizenAbility,
  ICitizenRaceChoice,
  IPlayerLineage,
} from '../db/citizens/citizen.d';
import type { IRaceCatalogEntry } from '../db/races/race.d';
import type {
  ICitizenRaceTraitOption,
  ICitizenRaceTraitRef,
} from '../db/citizens/citizen.d';
import { describeBonus, parseBonusOverride } from '../lib/raceRules';
import { isCreationChoiceTrait } from '../lib/raceView';
import type { AttributeKey } from '../lib/stats';
import {
  evolutionOf,
  hybridPoolOfParents,
  isMixedRace,
  raceChoiceIssues,
  raceLabelOf,
  resolveRaceTraits,
  traitMatchesRef,
  type IResolvedRaceTrait,
} from './raceTraits.service';

/**
 * O que a ficha mostra de uma raça e da escolha feita nela: a habilidade como
 * entrada da lista e a placa de linhagem.
 *
 * Puro, sem banco: o servidor o usa para resolver a ficha na leitura, e o
 * cliente para refletir uma escolha ainda não salva — a placa e as habilidades
 * precisam acompanhar o rascunho, e o texto sai do mesmo cálculo nos dois.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const shortString = (value: unknown, max = 200) =>
  typeof value === 'string' && value.length > 0 && value.length <= max
    ? value
    : undefined;

const imageOf = (race?: Pick<IRaceCatalogEntry, 'images'>) => {
  const image = race?.images?.[0];
  return image?.url ? { url: image.url, focus: image.focus } : undefined;
};

/** O rótulo curto da etiqueta de origem de uma habilidade racial. */
const originTagOf = (trait: IResolvedRaceTrait) =>
  trait.via === 'dominantBlood'
    ? 'sangue forte'
    : trait.via === 'hybridHeritage'
      ? 'herança híbrida'
      : trait.kind === 'sub'
        ? (trait.subraceName ?? 'sub-raça')
        : trait.kind === 'evo'
          ? (trait.subraceName ?? 'evolução')
          : trait.kind === 'base'
            ? 'raça base'
            : 'raça';

const fold = (text: string | undefined) =>
  (text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** O que os números da habilidade precisam saber do personagem. */
export interface IAbilityContext {
  level: number;
  proficiencyBonus: number;
  /** Modificador de cada atributo (o total já com a raça). */
  modifiers: Partial<Record<AttributeKey, number>>;
  lineage?: Pick<IPlayerLineage, 'draconic'>;
}

const ATTR_BY_NAME: [RegExp, AttributeKey][] = [
  [/^for/, 'str'],
  [/^des/, 'dex'],
  [/^con/, 'con'],
  [/^int/, 'int'],
  [/^sab/, 'wis'],
  [/^car/, 'cha'],
];

/** "1 a 4", "5 a 10", "17+", "20" → o nível cabe na faixa? */
function levelInRange(cell: string, level: number): boolean {
  const nums = (cell.match(/\d+/g) ?? []).map(Number);
  if (nums.length === 0) return false;
  if (nums.length === 1) {
    return /\+|ou mais/i.test(cell) ? level >= nums[0] : level === nums[0];
  }
  return level >= nums[0] && level <= nums[1];
}

const SAVE_DC =
  /8\s*\+\s*modificador\s+de\s+([A-Za-zÀ-ú]+)[^+]*\+\s*b[oô]nus\s+de\s+profici[eê]ncia/i;

/**
 * Os números da habilidade para ESTE personagem, derivados do texto dela e
 * nunca por nome: tabela por nível (linha do nível atual), tabela por bônus de
 * proficiência (linha do bônus atual), CD "8 + modificador de X + bônus de
 * proficiência" e o elemento da linhagem dracônica.
 */
export function abilityFacts(
  trait: IResolvedRaceTrait,
  ctx: IAbilityContext
): { label: string; value: string }[] {
  const facts: { label: string; value: string }[] = [];
  const level = Math.max(1, Math.round(ctx.level) || 1);

  const tables = [trait.table, trait.chosen?.table].filter(
    (t): t is NonNullable<typeof t> => !!t
  );
  for (const table of tables) {
    const head = fold(table.head[0]);
    const byLevel = /^nivel/.test(head);
    const byProficiency = /^bonus de proficiencia/.test(head);
    if (!byLevel && !byProficiency) continue;
    const row = table.rows.find((r) =>
      byLevel
        ? levelInRange(r[0] ?? '', level)
        : Number((r[0] ?? '').replace(/[^\d-]/g, '')) === ctx.proficiencyBonus
    );
    if (!row) continue;
    table.head.slice(1).forEach((label, i) => {
      if (row[i + 1]) facts.push({ label, value: row[i + 1] });
    });
  }

  const dcText = [
    ...(trait.meta?.extra ?? []).map((e) => e.value),
    trait.description,
  ].find((text) => SAVE_DC.test(text));
  const dc = dcText ? SAVE_DC.exec(dcText) : null;
  if (dc) {
    const key = ATTR_BY_NAME.find(([re]) => re.test(fold(dc[1])))?.[1];
    if (key) {
      facts.push({
        label: 'CD',
        value: String(8 + (ctx.modifiers[key] ?? 0) + ctx.proficiencyBonus),
      });
    }
  }

  const draconic = ctx.lineage?.draconic;
  if (draconic && /linhagem draconica/.test(fold(trait.description))) {
    facts.push({ label: 'Elemento', value: draconic.element });
  }
  return facts;
}

/** A habilidade racial como entrada da lista de habilidades da ficha. */
export function raceAbility(
  trait: IResolvedRaceTrait,
  ctx?: IAbilityContext
): ICitizenAbility {
  const facts = ctx ? abilityFacts(trait, ctx) : [];
  const text = [trait.description];
  if (trait.options?.length) {
    text.push(
      trait.chosen
        ? `Opção escolhida: ${trait.chosen.name}\n${trait.chosen.description}`
        : `Opções: ${trait.options.map((o) => o.name).join(' ou ')}.`
    );
  }
  return {
    name: trait.name,
    description: text.filter(Boolean).join('\n\n'),
    source: 'race',
    origin: trait.origin,
    ...(trait.via ? { via: trait.via } : {}),
    originTag: originTagOf(trait),
    ...(trait.chosen ? { option: trait.chosen.name } : {}),
    ...(facts.length ? { facts } : {}),
  };
}

/** O texto de incremento de um perfil: a correção da staff, se houver. */
const bonusText = (profile: {
  abilityScoreIncrease?: string;
  abilityBonusOverride?: string;
}) => {
  const override = parseBonusOverride(profile.abilityBonusOverride);
  return override
    ? describeBonus(override).join(' ')
    : profile.abilityScoreIncrease;
};

export function buildLineage(
  race: IRaceCatalogEntry,
  choice: ICitizenRaceChoice,
  bySlug: Map<string, IRaceCatalogEntry>,
  traits: IResolvedRaceTrait[]
): IPlayerLineage {
  const mixed = isMixedRace(race);
  const subrace = mixed
    ? undefined
    : race.subraces.find((s) => s.slug === choice.subrace);
  const issues = raceChoiceIssues(race, choice, bySlug);
  const dominantRace = mixed
    ? bySlug.get(choice.dominantParent ?? '')
    : undefined;
  const hybrid = race.choiceRules?.find((r) => r.kind === 'hybridHeritage');
  const evolution = mixed ? undefined : evolutionOf(race, choice);
  const draconic = mixed
    ? undefined
    : race.lineages?.find((l) => l.slug === choice.lineage);
  const familyLine = shortString(choice.familyLine, 80);

  // A evolução com aptidões próprias SUBSTITUI o pacote da raça quando uma
  // das habilidades dela diz `meta.replaces: Aptidões Raciais` (Elfo Estelar);
  // sem isso soma ao pacote (Alto Elfo: "+2 adicionais").
  const baseIncrease = (
    mixed
      ? [dominantRace ? bonusText(dominantRace) : undefined]
      : [bonusText(race), subrace ? bonusText(subrace) : undefined]
  ).filter((text): text is string => !!text?.trim());
  const evolutionText = evolution ? bonusText(evolution) : undefined;
  const replacesAptitudes = evolution?.traits.some(
    (t) =>
      fold(t.meta?.replaces).replace(/[^a-z]+/g, ' ') === 'aptidoes raciais'
  );
  const abilityScoreIncrease = evolutionText?.trim()
    ? replacesAptitudes
      ? [evolutionText]
      : [...baseIncrease, evolutionText]
    : baseIncrease;

  // Sub-raça que preenche um campo vence o da raça; vazio herda.
  const pick = (field: 'speed' | 'size' | 'languages') =>
    subrace?.[field]?.trim() || race[field]?.trim() || undefined;

  const parents = mixed
    ? [...(choice.parents ?? [])]
        .sort(
          (a, b) =>
            Number(b === choice.dominantParent) -
            Number(a === choice.dominantParent)
        )
        .flatMap((slug) => {
          const parent = bySlug.get(slug);
          return parent
            ? [
                {
                  slug,
                  name: parent.name,
                  dominant: slug === choice.dominantParent,
                  image: imageOf(parent),
                },
              ]
            : [];
        })
    : [];

  return {
    slug: race.slug,
    name: race.name,
    label: raceLabelOf(race, choice, bySlug),
    unique: race.unique,
    mixed,
    ...(subrace ? { subrace: { slug: subrace.slug, name: subrace.name } } : {}),
    hasSubraces: race.subraces.length > 0,
    // O Mestiço mostra o bônus BASE da raça dominante (Sangue Forte). A
    // correção da staff vale no lugar do texto (mesma regra da criação).
    abilityScoreIncrease,
    ...(draconic
      ? {
          draconic: {
            slug: draconic.slug,
            name: draconic.name,
            element: draconic.element,
            color: draconic.color,
          },
        }
      : {}),
    ...(evolution
      ? {
          evolution: {
            slug: evolution.slug,
            name: evolution.name,
            ...(evolution.access ? { access: evolution.access } : {}),
          },
        }
      : {}),
    ...(familyLine ? { familyLine } : {}),
    speed: pick('speed'),
    size: pick('size'),
    languages: pick('languages'),
    image: imageOf(race),
    parents,
    traitCount: traits.length,
    issues: issues.map((issue) => issue.message),
    ...(issues[0] ? { issueStep: issues[0].step } : {}),
    ...(mixed && hybrid
      ? {
          hybridPicked: choice.hybridTraits?.length ?? 0,
          hybridCount: hybrid.count ?? 2,
          hybridNames: traits
            .filter((trait) => trait.via === 'hybridHeritage')
            .map((trait) => trait.name),
        }
      : {}),
  };
}

const refOf = (value: unknown): ICitizenRaceTraitRef | undefined => {
  if (!isRecord(value)) return undefined;
  const race = shortString(value.race, 80);
  const name = shortString(value.name, 200);
  if (!race || !name) return undefined;
  const subrace = shortString(value.subrace, 80);
  return { race, ...(subrace ? { subrace } : {}), name };
};

export interface ISanitizeOptions {
  /**
   * A escolha já gravada NESTA mesma raça (quem chama só a passa quando a raça
   * não mudou). Dela vem a evolução quando quem grava não pode mexer nela.
   */
  stored?: ICitizenRaceChoice | null;
  /**
   * Só a staff define a evolução (as evoluções são concedidas pelo narrador).
   * Sem isto, o que chegou em `evolution` é ignorado e vale a gravada.
   */
  canSetEvolution?: boolean;
}

/**
 * Reduz o que chegou a uma escolha que a raça admite.
 *
 * O que não existe na raça (sub-raça de outra, origem desconhecida, habilidade
 * que não está no conjunto, opção que a habilidade não tem) é descartado em
 * vez de gravado: a escolha gravada nunca aponta para o vazio. O que FALTA não
 * é erro — a ficha aceita escolha incompleta e a mostra como tal.
 */
export function sanitizeRaceChoice(
  race: IRaceCatalogEntry,
  raw: unknown,
  bySlug: Map<string, IRaceCatalogEntry>,
  opts: ISanitizeOptions = {}
): ICitizenRaceChoice {
  const input = isRecord(raw) ? raw : {};
  const out: ICitizenRaceChoice = {};

  if (!isMixedRace(race)) {
    const subrace = shortString(input.subrace, 80);
    if (subrace && race.subraces.some((s) => s.slug === subrace)) {
      out.subrace = subrace;
    }
    const lineage = shortString(input.lineage, 80);
    if (lineage && race.lineages?.some((l) => l.slug === lineage)) {
      out.lineage = lineage;
    }
  } else {
    const parents = [
      ...new Set(
        (Array.isArray(input.parents) ? input.parents : [])
          .map((slug) => shortString(slug, 80))
          .filter((slug): slug is string => {
            if (!slug || slug === race.slug) return false;
            const parent = bySlug.get(slug);
            return !!parent && !isMixedRace(parent);
          })
      ),
    ];
    if (parents.length > 0) out.parents = parents;

    const dominant = shortString(input.dominantParent, 80);
    if (
      dominant &&
      parents.includes(dominant) &&
      race.choiceRules?.some((r) => r.kind === 'dominantBlood')
    ) {
      out.dominantParent = dominant;
    }

    const hybrid = race.choiceRules?.find((r) => r.kind === 'hybridHeritage');
    if (hybrid) {
      const pool = hybridPoolOfParents(parents, bySlug);
      const taken = new Set<IResolvedRaceTrait>();
      for (const item of Array.isArray(input.hybridTraits)
        ? input.hybridTraits
        : []) {
        const ref = refOf(item);
        const entry = ref && pool.find((t) => traitMatchesRef(t, ref));
        if (entry) taken.add(entry);
      }
      // A referência gravada é a canônica da entrada, o que a mantém igual
      // qualquer que seja o alias que o cliente mandou.
      const refs = [...taken].slice(0, hybrid.count ?? 2).map((e) => e.ref);
      if (refs.length > 0) out.hybridTraits = refs;
    }
  }

  // Linhagem familiar: texto livre de uma linha, sem efeito mecânico.
  if (typeof input.familyLine === 'string') {
    const familyLine = input.familyLine
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    if (familyLine) out.familyLine = familyLine;
  }

  // Evolução: só a staff a define; para os outros vale a que já está gravada.
  const known = (slug: unknown) =>
    typeof slug === 'string' && race.evolutions.some((e) => e.slug === slug)
      ? slug
      : undefined;
  const kept = known(opts.stored?.evolution);
  const evolution =
    opts.canSetEvolution && 'evolution' in input
      ? known(input.evolution)
      : kept;
  if (evolution && !isMixedRace(race)) out.evolution = evolution;

  const resolved = resolveRaceTraits(race, out, bySlug);
  const options: ICitizenRaceTraitOption[] = [];
  for (const item of Array.isArray(input.traitOptions)
    ? input.traitOptions
    : []) {
    if (!isRecord(item)) continue;
    const ref = refOf(item.ref);
    const option = shortString(item.option, 200);
    const trait = ref && resolved.find((t) => traitMatchesRef(t, ref));
    if (!trait || !option) continue;
    // Só a escolha de CRIAÇÃO fica gravada; a de uso (Chamado da Constelação)
    // é feita a cada uso e não pertence à ficha.
    if (!isCreationChoiceTrait(trait)) continue;
    if (!trait.options?.some((o) => o.name === option)) continue;
    if (options.some((o) => traitMatchesRef(trait, o.ref))) continue;
    options.push({ ref: trait.ref, option });
  }
  if (options.length > 0) out.traitOptions = options;

  return out;
}
