/**
 * From a kit to the fields of the `classes` document. Pure: shared by
 * `services/classImport.service.ts` and the on-screen edit service.
 */
import type { IClassKit } from '../../db/classes/classKit.d';
import { parseClassRoles } from '../../db/l10n/classes';
import { diffPaths } from '../classDoc/diff';

type Doc = Record<string, unknown>;

const json = <T>(value: T): T =>
  value === undefined ? value : JSON.parse(JSON.stringify(value));

/** Every piece leaves `draft`; `pending` and `reserved` ones stay as they are. */
export function publishedKit(kit: IClassKit): IClassKit {
  const publish = <T extends { status: string }>(list: T[]) =>
    list.map((p) =>
      p.status === 'draft' ? { ...p, status: 'published' as const } : p
    );
  return {
    ...kit,
    status: 'published',
    archetypes: publish(kit.archetypes),
    powers: publish(kit.powers),
    progression: publish(kit.progression),
    stances: publish(kit.stances),
    choiceSets: publish(kit.choiceSets),
    resources: publish(kit.resources),
  } as IClassKit;
}

/** The card text the kit implies: the first sentence of its identity. */
export function derivedShortDescription(kit: IClassKit): string | undefined {
  const summary = kit.identity?.split(/(?<=\.)\s/)[0];
  return summary && summary.charAt(0).toUpperCase() + summary.slice(1);
}

/** The class document fields, all taken from the kit. */
export function classFields(kit: IClassKit): Doc {
  const info = (label: string) =>
    kit.info.find((i) => i.label === label && !i.pending.length)?.value;
  const armor = info('Proficiências em armaduras');
  const shields = info('Proficiências em escudos');
  // Some documents write it in the singular. "Nenhuma…" and "Sem…" grant nothing.
  const tools = info('Ferramentas') ?? info('Ferramenta');
  return json({
    name: kit.name,
    edition: 2,
    description: kit.description.join('\n\n'),
    shortDescription: kit.shortDescription ?? derivedShortDescription(kit),
    roles: parseClassRoles(kit.roles.join(',')),
    image: kit.image?.url,
    hitDie: kit.hitDie,
    proficiencies: {
      armor: [armor, shields && `Escudos: ${shields}`]
        .filter(Boolean)
        .join('. '),
      weapons: info('Proficiências em armas'),
      tools: tools && !/^(nenhum|sem )/i.test(tools) ? tools : undefined,
      savingThrows: info('Salvaguardas'),
      skills: info('Perícias'),
    },
    isSpellcaster: false,
    isUnique: false,
    kit,
  });
}

/** Written by the import itself, or already decided before it gets here. */
const NOT_CARD = ['kit', 'edition', 'isUnique', 'selectable'];

/**
 * Keeps in `fields` what staff changed on the class itself: a stored value that
 * is not the one the stored kit implies. The document never overwrites it.
 * Returns the paths where it would have.
 */
export function keepCardChanges(
  fields: Doc,
  stored: Doc,
  storedKit: IClassKit
): string[] {
  const kept: string[] = [];
  const keep = (next: Doc, current: Doc, implied: Doc, prefix = '') => {
    for (const [key, value] of Object.entries(current)) {
      if (value === undefined || value === null) continue;
      if (!diffPaths(value, implied[key]).length) continue;
      if (diffPaths(value, next[key]).length) kept.push(prefix + key);
      next[key] = value;
    }
  };
  const implied = classFields(storedKit);
  const current = json(stored);
  // A field the stored kit does not imply may still come from the new one.
  const card = Object.keys({ ...implied, ...fields }).filter(
    (key) => key !== 'proficiencies' && !NOT_CARD.includes(key)
  );
  keep(
    fields,
    Object.fromEntries(card.map((key) => [key, current[key]])),
    implied
  );
  keep(
    fields.proficiencies as Doc,
    (current.proficiencies as Doc | undefined) ?? {},
    implied.proficiencies as Doc,
    'proficiencies.'
  );
  return kept;
}
