/**
 * The names a sheet quotes, looked up in the catalogs by exact name (case and
 * accents apart). Without a single match the text stands and it is said. Pure.
 */
import type { IFood, ISummon } from '../../db/summons/summon';
import { fold } from '../raceDoc/text';
import type { ISummonDocResult, ISummonDocWarning } from './types';
import { createReport } from './warnings';

export interface IDocCatalogs {
  /** Absent = the catalog could not be read. */
  monsters?: { _id?: unknown; name: string }[];
  items?: { slug: string; name: string }[];
}

const only = <T extends { name: string }>(list: T[], name: string) => {
  const found = list.filter((one) => fold(one.name) === fold(name));
  return found.length === 1 ? found[0] : undefined;
};

export function linkDoc(
  result: ISummonDocResult,
  { monsters, items }: IDocCatalogs
): ISummonDocResult {
  const { refs } = result;
  if (!refs) return result;
  const report = createReport();
  const summon: ISummon = structuredClone(result.summon);
  const unstatedSheet: string[] = [];

  for (const form of summon.forms) {
    const ref = Object.hasOwn(refs.bestiary, form.id)
      ? refs.bestiary[form.id]
      : undefined;
    if (!ref) continue;
    const id = monsters && only(monsters, ref.name)?._id;
    if (!id) {
      report.add(
        'Bestiário',
        monsters
          ? 'Criatura não encontrada no Bestiário pelo nome: a forma ficou sem ligação.'
          : 'Não consegui consultar o Bestiário: a forma ficou sem ligação.',
        `${form.name}: ${ref.name}`
      );
      continue;
    }
    if (ref.useSheet === undefined) unstatedSheet.push(form.id);
    // A linked form follows the Bestiary unless the sheet says otherwise.
    form.monster = { id: String(id), useSheet: ref.useSheet ?? true };
  }

  const named: { name: string; itemSlug?: string }[] = [
    ...(['accepted', 'preferred', 'unsuitable'] as const).flatMap(
      (key): IFood[] => summon.diet?.[key] ?? []
    ),
    ...(summon.drops ?? []),
    ...(summon.products ?? []),
  ];
  for (const record of named) {
    const slug = items && only(items, record.name)?.slug;
    if (slug) record.itemSlug = slug;
    else {
      report.add(
        'Itens',
        items
          ? 'Sem item cadastrado com este nome: fica só o texto.'
          : 'Não consegui consultar os itens: fica só o texto.',
        record.name
      );
    }
  }

  const warnings: ISummonDocWarning[] = [...result.warnings, ...report.list()];
  return { summon, warnings, refs: { ...refs, unstatedSheet } };
}
