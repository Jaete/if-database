import type {
  IEvolution,
  IRaceChoiceRule,
  IRaceData,
  IRaceLineage,
  IRaceTrait,
  ISubrace,
} from '../db/races/race.d';
import type { IHybridResult } from '../lib/hybrid/rules';
import type {
  ICitizenRaceChoice,
  ICitizenRaceTraitRef,
} from '../db/citizens/citizen.d';
import { originEntries, originLabels } from '../lib/hybrid/origins';
import { isCreationChoiceTrait, isRacialAptitudeTrait } from '../lib/raceView';

/**
 * Que habilidades raciais um personagem tem, a partir da raça e da escolha.
 *
 * Sem banco e sem `'use server'`: recebe as raças já carregadas, para a ficha
 * poder usar o mesmo cálculo no cliente enquanto o jogador escolhe.
 *
 * As regras:
 *   - Raça comum: as habilidades em comum da raça SOMAM às da sub-raça. Sem
 *     sub-raça, as em comum mais as da raça base (`baseOnlyTraits`).
 *   - Raça mista (Mestiço): não passa por aqui. As habilidades vêm da herança
 *     por pontos (`lib/hybrid/rules.ts`), que depende da matriz; ver
 *     `hybridResolvedTraits`.
 *   - Evolução (`choice.evolution`, ex.: Elfo Estelar): as habilidades em
 *     comum da raça, menos as que a evolução substitui (`meta.replaces`), mais
 *     as da evolução. As exclusivas da sub-raça anterior NÃO somam sozinhas: a
 *     staff acrescenta à mão o que o narrador decidir preservar.
 *   - Habilidade com `options[]`: a ficha guarda a opção escolhida em
 *     `traitOptions`. Só é pendência de criação quando a habilidade diz
 *     "Criação do personagem" em `meta.choice` (Sopro Ancestral); uma escolha
 *     por uso ("Chamado da Constelação") nunca trava a ficha.
 */

type RaceLike = Pick<
  IRaceData,
  'name' | 'slug' | 'traits' | 'baseOnlyTraits' | 'choiceRules'
> & {
  subraces: Pick<ISubrace, 'name' | 'slug' | 'traits'>[];
  evolutions?: (Pick<IEvolution, 'name' | 'slug' | 'traits'> &
    Partial<
      Pick<
        IEvolution,
        | 'access'
        | 'exclusiveOf'
        | 'abilityScoreIncrease'
        | 'abilityBonusOverride'
      >
    >)[];
  lineages?: IRaceLineage[];
};

/** Uma habilidade concedida, com a origem para a ficha mostrar de onde veio. */
export interface IResolvedRaceTrait extends IRaceTrait {
  /** A referência canônica: a primeira ocorrência do conjunto. */
  ref: ICitizenRaceTraitRef;
  /** Toda referência que aponta para esta mesma habilidade, `ref` incluída. */
  aliases: ICitizenRaceTraitRef[];
  /** "Elfos", "Elfos · Drows". */
  origin: string;
  /** Onde mora na raça: em comum, só da raça base, de uma sub-raça ou de uma evolução. */
  kind: 'common' | 'base' | 'sub' | 'evo';
  /** Nome da sub-raça (`sub`) ou da evolução (`evo`). */
  subraceName?: string;
  /** Por qual regra veio, numa raça mista. */
  via?: IRaceChoiceRule['kind'];
  /** A opção escolhida, nas habilidades com `options[]`. */
  chosen?: IRaceTrait;
  /** Granted by the staff, outside the rules (point-based heritage only). */
  staffGranted?: boolean;
  /** Point-based heritage only: a requirement is missing. */
  noEffect?: boolean;
  /** Point-based heritage only: no effect until the staff releases it. */
  pendingAnatomy?: boolean;
}

/**
 * Tira da raça a habilidade que a sub-raça substitui (`meta.replaces`):
 * Prioridade Cósmica no lugar de Prioridade Mágica.
 */
const withoutReplaced = (
  common: IRaceTrait[] | undefined,
  subTraits: IRaceTrait[] | undefined
) => {
  const replaced = new Set(
    (subTraits ?? []).map((trait) => fold(trait.meta?.replaces)).filter(Boolean)
  );
  return (common ?? []).filter((trait) => !replaced.has(fold(trait.name)));
};

export const isMixedRace = (race: Pick<RaceLike, 'choiceRules'>) =>
  (race.choiceRules?.length ?? 0) > 0;

const tag = (
  traits: IRaceTrait[] | undefined,
  race: RaceLike,
  kind: IResolvedRaceTrait['kind'],
  subrace?: { slug: string; name: string }
): IResolvedRaceTrait[] =>
  (traits ?? [])
    // Aptidões Raciais é só informativa: nunca vira habilidade concedida.
    .filter((trait) => !isRacialAptitudeTrait(trait))
    .map((trait) => {
      const ref: ICitizenRaceTraitRef = {
        race: race.slug,
        ...(subrace ? { subrace: subrace.slug } : {}),
        name: trait.name,
      };
      return {
        ...trait,
        ref,
        aliases: [ref],
        origin: subrace ? `${race.name} · ${subrace.name}` : race.name,
        kind,
        ...(subrace ? { subraceName: subrace.name } : {}),
      };
    });

/** As habilidades da evolução: a origem é "Elfos · Elfo Estelar". */
const tagEvolution = (
  race: RaceLike,
  evolution: { slug: string; name: string; traits: IRaceTrait[] }
): IResolvedRaceTrait[] =>
  tag(evolution.traits, race, 'evo', evolution).map((trait) => ({
    ...trait,
    // A referência da habilidade de evolução não colide com a de uma sub-raça.
    ref: { ...trait.ref, subrace: `evolucao:${evolution.slug}` },
    aliases: [{ ...trait.ref, subrace: `evolucao:${evolution.slug}` }],
  }));

/** A evolução da escolha, quando a raça a tem. */
export const evolutionOf = (
  race: RaceLike,
  choice: ICitizenRaceChoice | undefined
) =>
  choice?.evolution
    ? race.evolutions?.find((e) => e.slug === choice.evolution)
    : undefined;

/** Nome e descrição sem acento, caixa, pontuação nem espaço repetido. */
const fold = (text: string | undefined) =>
  (text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** A identidade de conteúdo de uma habilidade: o que a faz "a mesma". */
const contentKey = (trait: Pick<IRaceTrait, 'name' | 'description'>) =>
  `${fold(trait.name)}|${fold(trait.description)}`;

const sameRef = (a: ICitizenRaceTraitRef, b: ICitizenRaceTraitRef) =>
  a.race === b.race &&
  (a.subrace ?? '') === (b.subrace ?? '') &&
  a.name === b.name;

/** A referência aponta para esta habilidade (por qualquer um dos aliases). */
export const traitMatchesRef = (
  trait: Pick<IResolvedRaceTrait, 'aliases'>,
  ref: ICitizenRaceTraitRef
) => trait.aliases.some((alias) => sameRef(alias, ref));

/** O mesmo nome e texto em lugares diferentes. */
export const sameContent = (a: IRaceTrait, b: IRaceTrait) =>
  contentKey(a) === contentKey(b);

/** O nome que a ficha mostra para a raça e a escolha: "Elfos (Drows)". */
export function raceLabelOf(
  race: RaceLike,
  choice: ICitizenRaceChoice | undefined,
  racesBySlug: Map<string, RaceLike>
): string {
  if (!isMixedRace(race)) {
    const subrace = race.subraces.find((s) => s.slug === choice?.subrace);
    return subrace ? `${race.name} (${subrace.name})` : race.name;
  }
  const entries = originEntries(choice)
    .filter((entry) => racesBySlug.has(entry.race))
    .sort((a, b) => Number(b.dominant) - Number(a.dominant));
  const names = originLabels(entries, racesBySlug);
  return names.length > 0 ? `Mestiço (${names.join(' + ')})` : 'Mestiço';
}

/** Em que passo do seletor cada pendência se resolve. */
export type RaceChoiceStep =
  'raca' | 'subraca' | 'origens' | 'sangue' | 'heranca' | 'linhagem' | 'opcoes';

export interface IRaceChoiceIssue {
  step: RaceChoiceStep;
  message: string;
}

/**
 * O que está errado numa escolha, com o passo do seletor onde se resolve.
 * Vazio quando a escolha está completa e válida.
 */
export function raceChoiceIssues(
  race: RaceLike,
  choice: ICitizenRaceChoice | undefined
): IRaceChoiceIssue[] {
  const issues: IRaceChoiceIssue[] = [];
  const add = (step: RaceChoiceStep, message: string) =>
    issues.push({ step, message });

  // A mixed race is checked by the heritage evaluation, not here.
  if (!isMixedRace(race)) {
    if (
      choice?.subrace &&
      !race.subraces.some((subrace) => subrace.slug === choice.subrace)
    ) {
      add('subraca', `"${choice.subrace}" não é sub-raça de ${race.name}.`);
    }
    if ((race.lineages?.length ?? 0) > 0) {
      if (!choice?.lineage) {
        add('linhagem', `Escolha a linhagem de ${race.name}.`);
      } else if (!race.lineages?.some((l) => l.slug === choice.lineage)) {
        add('linhagem', `"${choice.lineage}" não é linhagem de ${race.name}.`);
      }
    }
  }

  // Habilidade que manda escolher uma opção NA CRIAÇÃO: a ficha precisa dizer
  // qual. Escolha por uso (Chamado da Constelação) não é pendência.
  for (const trait of resolveRaceTraits(race, choice)) {
    if (!isCreationChoiceTrait(trait)) continue;
    if (!trait.chosen) {
      add('opcoes', `Escolha uma opção de "${trait.name}".`);
    }
  }

  return issues;
}

/**
 * O que está errado numa escolha, em pt-BR para a ficha mostrar. Vazio quando
 * a escolha está completa e válida.
 */
export const validateRaceChoice = (
  race: RaceLike,
  choice: ICitizenRaceChoice | undefined
): string[] => raceChoiceIssues(race, choice).map((issue) => issue.message);

/** Põe em cada habilidade com `options[]` a opção que a ficha escolheu. */
function withChosenOptions(
  traits: IResolvedRaceTrait[],
  choice: ICitizenRaceChoice | undefined
): IResolvedRaceTrait[] {
  const picks = choice?.traitOptions ?? [];
  return traits.map((trait) => {
    if (!trait.options?.length) return trait;
    const pick = picks.find((p) => traitMatchesRef(trait, p.ref));
    const chosen = trait.options.find((o) => o.name === pick?.option);
    return chosen ? { ...trait, chosen } : trait;
  });
}

/**
 * As habilidades raciais que o personagem tem.
 *
 * Escolha incompleta não é erro aqui: concede o que já dá para conceder. Quem
 * precisa saber se está completa chama `validateRaceChoice`.
 */
export function resolveRaceTraits(
  race: RaceLike,
  choice: ICitizenRaceChoice | undefined
): IResolvedRaceTrait[] {
  if (isMixedRace(race)) return [];

  const evolution = evolutionOf(race, choice);
  if (evolution) {
    // Evolução: as em comum (sem as substituídas) e as da própria evolução.
    return withChosenOptions(
      [
        ...tag(withoutReplaced(race.traits, evolution.traits), race, 'common'),
        ...tagEvolution(race, evolution),
      ],
      choice
    );
  }
  const subrace = race.subraces.find((s) => s.slug === choice?.subrace);
  return withChosenOptions(
    subrace
      ? [
          ...tag(withoutReplaced(race.traits, subrace.traits), race, 'common'),
          ...tag(subrace.traits, race, 'sub', subrace),
        ]
      : [
          ...tag(race.traits, race, 'common'),
          ...tag(race.baseOnlyTraits, race, 'base'),
        ],
    choice
  );
}

/**
 * The traits of a point-based mixed character, in the shape the sheet lists.
 * The origin of each one is the race and sub-race it comes from.
 */
export function hybridResolvedTraits(
  result: IHybridResult,
  racesBySlug: Map<string, RaceLike>
): IResolvedRaceTrait[] {
  return result.traits.map((held) => {
    const race = racesBySlug.get(held.ref.race);
    const evo = held.ref.subrace?.startsWith('evolucao:')
      ? race?.evolutions?.find((e) => `evolucao:${e.slug}` === held.ref.subrace)
      : undefined;
    const sub = race?.subraces.find((s) => s.slug === held.ref.subrace);
    const place = evo ?? sub;
    const raceName = race?.name ?? held.ref.race;
    const chosen = held.trait.options?.find((o) => o.name === held.option);
    return {
      ...held.trait,
      ref: held.ref,
      aliases: [held.ref],
      origin: place ? `${raceName} · ${place.name}` : raceName,
      kind: evo ? 'evo' : sub ? 'sub' : 'common',
      ...(place ? { subraceName: place.name } : {}),
      ...(held.via === 'staff'
        ? { staffGranted: true }
        : {
            via:
              held.via === 'strongBlood' ? 'dominantBlood' : 'hybridHeritage',
          }),
      ...(chosen ? { chosen } : {}),
      ...(held.effective ? {} : { noEffect: true }),
      ...(held.pendingAnatomy ? { pendingAnatomy: true } : {}),
    };
  });
}
