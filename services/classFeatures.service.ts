import type { ICitizenAbility } from '../db/citizens/citizen';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassFeature, IFeatureTable } from '../db/classes/class.d';
import type { IClassKit } from '../db/classes/classKit.d';
import CharacterClassModel from '../db/classes/classes';
import { archetypePickOf, featureKey } from '../db/l10n/classes';
import { withLooseTables } from '../lib/classKitEdits/tables';
import {
  toClassSheet,
  type IPlayerClassSource,
} from '../lib/classRules/fromPlayer';
import {
  heldChoices,
  optionSetOf,
  replacementOf,
} from '../lib/classRules/options';
import { readerView } from '../lib/classRules/readerView';
import {
  grantedPowers,
  isTechnique,
  slotLevels,
} from '../lib/classRules/slots';
import type { IClassViewPower } from '../lib/classView/types';
import { isPublicClass } from '../lib/classView/visibility';

/**
 * As características que a classe ligada concede, prontas para a ficha.
 *
 * O que decide QUANDO uma característica é concedida é a tabela de progressão
 * (`levels[].grants`), não o campo `level` das descrições: os dois discordam em
 * várias classes, e a tabela é a fonte do fórum para progressão. As descrições
 * entram só como texto, casadas por nome dobrado.
 *
 * Concessão com mais de uma opção é escolha do jogador ("Marca + Localização
 * de Armadilhas ou Ataque Furtivo" concede Marca e UMA das outras duas) e fica
 * de fora: só o que é garantido pode entrar na ficha sozinho. O mesmo vale para
 * a opção marcada com `*`, que depende de um requisito que só o jogador sabe se
 * cumpre.
 */

/**
 * Devolve a descrição com as tabelas da característica no lugar do marcador.
 *
 * A ficha renderiza texto corrido, e não o rich text da página de classe. Em
 * vez de descartar a tabela — a "Forma de Enxame" do druida é quase só tabela —
 * ela é achatada em linhas no ponto em que estava.
 */
function flattenTables(
  description: string | undefined,
  tables: IFeatureTable[] | undefined
): string | undefined {
  if (!tables?.length) return description;

  return withLooseTables(description ?? '', tables.length).replace(
    /\[\[tabela:(\d+)\]\]/g,
    (match, index) => {
      const table = tables[Number(index)];
      if (!table) return match;
      const rows = table.headers ? [table.headers, ...table.rows] : table.rows;
      return rows.map((row) => row.join(' — ')).join('\n');
    }
  );
}

/** Índice de nome dobrado → descrição, montado uma vez por classe. */
function describeBy(features: IClassFeature[] | undefined) {
  const index = new Map<string, IClassFeature>();
  for (const feature of features ?? []) {
    const key = featureKey(feature.name);
    // A primeira ocorrência vence: há classes que repetem o nome em níveis
    // diferentes (a mesma característica, melhorada), e a entrada do nível mais
    // baixo é a que descreve o que ela é.
    if (!index.has(key)) index.set(key, feature);
  }
  return index;
}

/**
 * As características de classe de um personagem de nível `level`.
 *
 * Sem classe ligada ou sem nível não há nada a conceder: a ficha de texto livre
 * continua funcionando exatamente como antes.
 */
export async function getGrantedClassAbilities(
  classId: string | undefined,
  level: number | undefined,
  // A leitura da ficha carrega a classe uma vez e a passa a todos os
  // resolvedores; `undefined` = buscar aqui.
  preloaded?: Pick<ICharacterClass, 'edition' | 'levels' | 'features'> | null
): Promise<ICitizenAbility[]> {
  if (!classId || !/^[0-9a-f]{24}$/i.test(String(classId))) return [];
  const upTo = Number(level);
  if (!Number.isFinite(upTo) || upTo < 1) return [];

  const klass =
    preloaded === undefined
      ? await CharacterClassModel.findById(classId)
          .select('edition levels features')
          .lean<Pick<ICharacterClass, 'edition' | 'levels' | 'features'>>()
      : preloaded;
  // Class 2.0 is resolved by `getKitClassAbilities`.
  if (!klass || klass.edition === 2) return [];

  const described = describeBy(klass.features);
  const granted: ICitizenAbility[] = [];
  const seen = new Set<string>();

  const rows = (klass.levels ?? [])
    .filter((row) => row.level <= upTo)
    .sort((a, b) => a.level - b.level);

  /** Acrescenta uma concessão garantida, se já não tiver entrado. */
  const grant = (name: string, level: number) => {
    const key = featureKey(name);
    if (!key || seen.has(key)) return;
    seen.add(key);

    const feature = described.get(key);
    granted.push({
      // O nome da descrição vence o da tabela: é o acentuado e o que a
      // página da classe mostra.
      name: feature?.name ?? name,
      description: flattenTables(feature?.description, feature?.tables),
      source: 'class',
      level,
    });
  };

  for (const row of rows) {
    for (const cell of row.grants ?? []) {
      if (cell.options.length !== 1) continue;
      const [option] = cell.options;
      if (option.requiresPrerequisite) continue;

      // "Arquétipo" e "Habilidade de Arquétipo" não são características: são o
      // pedido de uma escolha, feita no bloco de arquétipo da ficha. O que
      // vier colado ao marcador ("Habilidade do arquétipo e Arqueiro Mestre")
      // é concessão de verdade e continua entrando.
      const pick = archetypePickOf(option.name);
      if (pick) {
        if (pick.rest) grant(pick.rest, row.level);
        continue;
      }

      grant(option.name, row.level);
    }
  }

  return granted;
}

/**
 * As características que o jogador ESCOLHEU entre opções ("Mente Clara ou
 * Aura do Medo"). A ficha guarda só `{ level, name }`; a descrição vem daqui.
 */
export function getChosenClassAbilities(
  choices: unknown,
  klass: Pick<ICharacterClass, 'features'> | null
): ICitizenAbility[] {
  if (!Array.isArray(choices) || !klass) return [];
  const described = describeBy(klass.features);
  const out: ICitizenAbility[] = [];
  for (const choice of choices) {
    const name = String(choice?.name ?? '');
    if (!name) continue;
    const feature = described.get(featureKey(name));
    out.push({
      name: feature?.name ?? name,
      description: flattenTables(feature?.description, feature?.tables),
      source: 'class',
      level: Number(choice?.level) || undefined,
    });
  }
  return out;
}

/**
 * As escolhas das listas da classe ("Técnicas de Investida") viradas em
 * habilidades da ficha. A ficha guarda só `{ catalog, item, level }`; o texto
 * vem da lista, na leitura. O item de texto livre ("Outro tipo de Atuação:
 * Dança") não tem descrição na lista e entra com o que foi escrito.
 */
export function getCatalogPickAbilities(
  picks: unknown,
  catalogs:
    | {
        slug: string;
        name: string;
        items?: {
          name: string;
          description?: string;
          tables?: IFeatureTable[];
        }[];
      }[]
    | null
): ICitizenAbility[] {
  if (!Array.isArray(picks) || !catalogs) return [];
  const out: ICitizenAbility[] = [];
  for (const pick of picks) {
    const catalog = catalogs.find((c) => c.slug === pick?.catalog);
    const name = String(pick?.item ?? '');
    if (!catalog || !name) continue;
    const item = catalog.items?.find((i) => i.name === name);
    out.push({
      name,
      description: flattenTables(item?.description, item?.tables) ?? '',
      source: 'class',
      origin: catalog.name,
      level: Number(pick?.level) || undefined,
    });
  }
  return out;
}

/**
 * As escolhas de características com `choice` (a arma inicial do Armeiro)
 * viradas em habilidades da ficha. A ficha guarda só `{ feature, value, level }`;
 * o rótulo e o nome da característica vêm da classe, na leitura, então
 * reimportar a classe não desencontra o que foi gravado.
 */
export function getFeaturePickAbilities(
  picks: unknown,
  klass: Pick<ICharacterClass, 'features'> | null
): ICitizenAbility[] {
  if (!Array.isArray(picks) || !klass) return [];
  const described = describeBy(klass.features);
  const out: ICitizenAbility[] = [];
  for (const pick of picks) {
    const value = String(pick?.value ?? '').trim();
    const feature = described.get(String(pick?.feature ?? ''));
    if (!value || !feature?.choice) continue;
    out.push({
      name: `${feature.choice.label}: ${value}`,
      description: `Escolha feita em ${feature.name}.`,
      source: 'class',
      level: Number(pick?.level) || undefined,
    });
  }
  return out;
}

/**
 * Class 2.0 (`edition === 2`): what the kit grants at the sheet's level plus
 * the stored picks. An unpublished class gives names and levels only.
 */
export function getKitClassAbilities(
  player: IPlayerClassSource,
  klass: { edition?: number; kit?: IClassKit }
): ICitizenAbility[] {
  const { kit } = klass;
  if (klass.edition !== 2 || !kit) return [];
  const published = isPublicClass(klass);
  const view = readerView(kit);
  const sheet = toClassSheet(kit, player);
  // A hidden archetype (reserved slot) grants nothing.
  const archetype = view.archetypes.find((a) => a.id === sheet.archetype?.id);
  if (!archetype) delete sheet.archetype;

  const shown = new Map<string, IClassViewPower>(
    [
      ...view.abilities,
      ...view.techniques,
      ...view.archetypes.flatMap((a) => [...a.abilities, ...a.techniques]),
    ].map((p) => [p.id, p])
  );
  const sets = new Map(
    [...view.choices, ...view.archetypes.flatMap((a) => a.choices)].map((c) => [
      c.id,
      c,
    ])
  );
  const describe = (power: IClassViewPower) =>
    published
      ? {
          description: flattenTables(
            power.description,
            power.tables.map((t) => ({ headers: t.head, rows: t.rows }))
          ),
        }
      : {};

  const out: ICitizenAbility[] = grantedPowers(kit, sheet).flatMap((p) => {
    const power = shown.get(p.id);
    return power
      ? [
          {
            name: power.name,
            ...describe(power),
            source:
              p.origin === 'archetype'
                ? ('archetype' as const)
                : ('class' as const),
            level: p.level ?? 1,
          },
        ]
      : [];
  });

  // One pick per open slot: a sheet that lost levels keeps the rest stored.
  const free = slotLevels(kit, sheet.level, sheet.archetype?.id);
  // What belongs to another archetype stays stored but is not shown.
  const ofOther = (id?: string) => !!id && id !== archetype?.id;
  for (const pick of sheet.techniques) {
    const slot = free.indexOf(pick.slotLevel);
    const raw = kit.powers.find((p) => p.id === pick.powerId);
    const power = shown.get(pick.powerId);
    if (slot < 0 || !raw || !power || !isTechnique(raw)) continue;
    if (raw.origin === 'exclusive' && ofOther(raw.archetypeId)) continue;
    free.splice(slot, 1);
    const set = optionSetOf(kit, raw);
    const option =
      published && set && pick.option
        ? set.freeText
          ? pick.option
          : (sets.get(set.id)?.options.find((o) => o.id === pick.option)
              ?.name ?? shown.get(pick.option)?.name)
        : undefined;
    out.push({
      // The option is part of the name: a repeatable technique stays distinct.
      name: option ? `${power.name} (${option})` : power.name,
      ...describe(power),
      source: 'class',
      level: pick.slotLevel,
    });
  }

  if (!published) return out;
  for (const { setId, optionId } of heldChoices(kit, sheet)) {
    const set = sets.get(setId);
    const option = set?.freeText
      ? optionId.trim()
      : set?.options.find((o) => o.id === optionId)?.name;
    if (!set || !option || replacementOf(kit, sheet, setId)) continue;
    if (ofOther(kit.choiceSets.find((c) => c.id === setId)?.archetypeId)) {
      continue;
    }
    out.push({
      name: `${set.name}: ${option}`,
      description: 'Escolha de classe.',
      source: 'class',
    });
  }
  return out;
}

/**
 * Funde as características da classe na lista da ficha.
 *
 * Uma entrada manual de mesmo nome é substituída pela da classe, no lugar em
 * que estava: são as fichas preenchidas à mão antes deste vínculo existir, que
 * passam a ter a descrição do códice em vez da cópia. Como entrada de classe
 * nunca é gravada (ver `stripClassAbilities`), a cópia manual desaparece do
 * documento no primeiro save — que é o resultado desejado.
 */
export function mergeClassAbilities(
  abilities: ICitizenAbility[] | undefined,
  granted: ICitizenAbility[]
): ICitizenAbility[] {
  if (granted.length === 0) return abilities ?? [];

  // A habilidade racial não casa por nome: duas da Herança Híbrida podem ter o
  // mesmo nome com descrições diferentes, e uma entrada manual de mesmo nome
  // não pode ser trocada em silêncio. Entra sempre como acréscimo.
  const appended = (a: ICitizenAbility) =>
    a.source === 'race' || a.source === 'evolution';
  const added = granted.filter(appended);
  if (added.length > 0) {
    return [
      ...mergeClassAbilities(
        abilities,
        granted.filter((a) => !appended(a))
      ),
      ...added,
    ];
  }

  const byKey = new Map(granted.map((a) => [featureKey(a.name ?? ''), a]));
  const used = new Set<string>();

  const merged = (abilities ?? []).map((ability) => {
    const key = featureKey(ability.name ?? '');
    const replacement = byKey.get(key);
    if (!replacement || used.has(key)) return ability;
    used.add(key);
    return replacement;
  });

  return [
    ...merged,
    ...granted.filter((a) => !used.has(featureKey(a.name ?? ''))),
  ];
}

/**
 * Tira da gravação o que veio da classe.
 *
 * A ficha devolvida pela leitura já traz as características da classe, as
 * habilidades do arquétipo escolhido e as da raça, e o editor manda a lista inteira de
 * volta. Sem esta limpeza, o vínculo viraria uma cópia embutida no primeiro
 * save — e a próxima correção no códice deixaria de aparecer nesta ficha.
 */
export function stripClassAbilities(
  abilities: unknown
): ICitizenAbility[] | undefined {
  if (!Array.isArray(abilities)) return undefined;
  return abilities.filter(
    (ability) =>
      !ability ||
      typeof ability !== 'object' ||
      (ability.source !== 'class' &&
        ability.source !== 'archetype' &&
        ability.source !== 'race' &&
        ability.source !== 'evolution')
  );
}
