import type {
  IClassKit,
  IKitPower,
  IKitRequirement,
} from '../../db/classDrafts/classKit.d';
import { fold, slugify } from '../raceDoc/text';
import type { IClassDocIssue, IClassOverlay } from './types';

/** Everything the document says inside one power. */
const textOfPower = (power: IKitPower) =>
  [
    power.name,
    ...power.tags,
    power.summary ?? '',
    power.description,
    ...(power.tables ?? []).flatMap((t) => [t.head, ...t.rows].flat()),
  ].join('\n');

const loosely = (text: string) => fold(text.replace(/\s+/g, ' '));

/**
 * Applies the overlay; every entry must quote text the document really has, and
 * an entry about one power must quote that power's own text.
 */
export function applyOverlay(
  kit: IClassKit,
  overlay: IClassOverlay,
  source: string,
  issues: IClassDocIssue[]
) {
  const fail = (where: string, message: string) =>
    issues.push({ level: 'error', where, message });
  const quoted = (where: string, quote: string, power?: IKitPower) => {
    if (!quote?.trim() || !source.includes(quote)) {
      fail(where, `Trecho citado não existe no documento: "${quote}"`);
      return false;
    }
    if (power && !loosely(textOfPower(power)).includes(loosely(quote))) {
      fail(where, `Trecho citado não está em "${power.name}": "${quote}"`);
      return false;
    }
    return true;
  };
  // "P95", or "power:<id>" for a power the document did not number.
  const byRef = (ref: string) =>
    kit.powers.find((p) => p.ref === ref || `power:${p.id}` === ref);
  const archetypeOf = (id: string) => kit.archetypes.find((a) => a.id === id);
  const pieceOf = (target: string) => {
    if (target.startsWith('archetype:')) return archetypeOf(target.slice(10));
    if (target.startsWith('stance:')) {
      return kit.stances.find((s) => s.id === target.slice(7));
    }
    if (target.startsWith('nivel:')) {
      return kit.progression.find((l) => l.level === Number(target.slice(6)));
    }
    return byRef(target);
  };

  if (overlay.archetypeLevel) {
    const { level, quote } = overlay.archetypeLevel;
    if (quoted('archetypeLevel', quote)) kit.archetypeLevel = level;
  }
  if (overlay.stanceSwitch && kit.stanceSwitch) {
    const { type, quote } = overlay.stanceSwitch;
    if (quoted('stanceSwitch', quote)) kit.stanceSwitch.type = type;
  }

  if (overlay.creation) {
    const { savingThrows, skills, equipment, gil } = overlay.creation;
    const quotes = [
      savingThrows.quote,
      skills.quote,
      ...equipment.quotes,
      gil.quote,
    ];
    const found = quotes.map((quote) => quoted('creation', quote));
    for (const name of skills.list) {
      if (!skills.quote.includes(name)) {
        fail('creation', `Perícia "${name}" não está no trecho citado.`);
      }
    }
    if (!gil.quote.includes(String(gil.amount))) {
      fail('creation', 'O gil não está no trecho citado.');
    }
    if (found.every(Boolean)) {
      kit.creation = {
        savingThrows: {
          fixed: savingThrows.fixed,
          choose: savingThrows.choose,
        },
        skills: { count: skills.count, list: skills.list },
        equipment: { grants: equipment.grants, extras: equipment.extras },
        gil: gil.amount,
      };
    }
  }

  for (const entry of overlay.requirements ?? []) {
    if (!quoted(entry.target, entry.quote, byRef(entry.target))) continue;
    const piece = pieceOf(entry.target);
    if (!piece || !('requires' in piece || byRef(entry.target))) {
      fail(entry.target, 'Alvo do requisito não existe.');
      continue;
    }
    const holder = piece as { requires?: IKitRequirement[] };
    holder.requires = [...(holder.requires ?? []), entry.requirement];
  }

  for (const entry of overlay.powers ?? []) {
    const power = byRef(entry.ref);
    if (!quoted(entry.ref, entry.quote, power)) continue;
    if (!power) {
      fail(entry.ref, 'Habilidade não existe.');
      continue;
    }
    if (entry.limits) power.limits = entry.limits;
    for (const ref of entry.improves ?? []) {
      const other = byRef(ref);
      if (!other) fail(entry.ref, `Aprimora ${ref}, que não existe.`);
      else power.improves = [...new Set([...(power.improves ?? []), other.id])];
    }
  }

  for (const entry of overlay.choiceSets ?? []) {
    const owner = entry.powerRef ? byRef(entry.powerRef) : undefined;
    if (!quoted(entry.id, entry.quote, owner)) continue;
    let names = entry.options ?? [];
    for (const name of names) {
      if (!fold(source).includes(fold(name))) {
        fail(entry.id, `Opção "${name}" não aparece no documento.`);
      }
    }
    if (entry.optionsFromTable) {
      const { ref, column } = entry.optionsFromTable;
      const table = byRef(ref)?.tables?.[0];
      if (!table) {
        fail(entry.id, `${ref} não tem tabela de opções.`);
        continue;
      }
      names = table.rows.map((row) => row[column]);
    }
    if (entry.powerRef && !owner) {
      fail(entry.id, `${entry.powerRef} não existe.`);
    }
    if (entry.archetypeId && !archetypeOf(entry.archetypeId)) {
      fail(entry.id, `Arquétipo "${entry.archetypeId}" não existe.`);
    }
    const pending = entry.pending ?? [];
    kit.choiceSets.push({
      id: entry.id,
      name: entry.name,
      ...(entry.archetypeId ? { archetypeId: entry.archetypeId } : {}),
      ...(owner ? { powerId: owner.id } : {}),
      ...(entry.picks ? { picks: entry.picks } : {}),
      ...(entry.picksFormula ? { picksFormula: entry.picksFormula } : {}),
      ...(entry.freeText ? { freeText: true } : {}),
      options: names.map((name) => ({ id: slugify(name), name })),
      status: pending.length ? 'pending' : 'draft',
      pending,
    });
  }

  for (const { quote, pending = [], ...resource } of overlay.resources ?? []) {
    if (!quoted(resource.id, quote)) continue;
    if (resource.archetypeId && !archetypeOf(resource.archetypeId)) {
      fail(resource.id, `Arquétipo "${resource.archetypeId}" não existe.`);
    }
    kit.resources.push({
      ...resource,
      status: pending.length ? 'pending' : 'draft',
      pending,
    });
  }

  /** Pendings with no piece to hang on stay at draft level only. */
  const loose: { target: string; text: string }[] = [];
  for (const { target, text, quote } of overlay.pendings ?? []) {
    if (!quoted(target, quote, byRef(target))) continue;
    const piece = pieceOf(target);
    if (piece) piece.pending.push(text);
    else loose.push({ target, text });
  }
  return loose;
}
