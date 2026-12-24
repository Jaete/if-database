import type {
  IClassKit,
  IKitRequirement,
} from '../../db/classDrafts/classKit.d';
import { fold, slugify } from '../raceDoc/text';
import type { IClassDocIssue, IClassOverlay } from './types';

/** Applies the overlay; every entry must quote text the document really has. */
export function applyOverlay(
  kit: IClassKit,
  overlay: IClassOverlay,
  source: string,
  issues: IClassDocIssue[]
) {
  const fail = (where: string, message: string) =>
    issues.push({ level: 'error', where, message });
  const quoted = (where: string, quote: string) => {
    if (quote?.trim() && source.includes(quote)) return true;
    fail(where, `Trecho citado não existe no documento: "${quote}"`);
    return false;
  };
  const byRef = (ref: string) => kit.powers.find((p) => p.ref === ref);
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

  for (const entry of overlay.requirements ?? []) {
    if (!quoted(entry.target, entry.quote)) continue;
    const piece = pieceOf(entry.target);
    if (!piece || !('requires' in piece || entry.target.startsWith('P'))) {
      fail(entry.target, 'Alvo do requisito não existe.');
      continue;
    }
    const holder = piece as { requires?: IKitRequirement[] };
    holder.requires = [...(holder.requires ?? []), entry.requirement];
  }

  for (const entry of overlay.powers ?? []) {
    if (!quoted(entry.ref, entry.quote)) continue;
    const power = byRef(entry.ref);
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
    if (!quoted(entry.id, entry.quote)) continue;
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
    const power = entry.powerRef ? byRef(entry.powerRef) : undefined;
    if (entry.powerRef && !power) {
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
      ...(power ? { powerId: power.id } : {}),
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
    if (!quoted(target, quote)) continue;
    const piece = pieceOf(target);
    if (piece) piece.pending.push(text);
    else loose.push({ target, text });
  }
  return loose;
}
