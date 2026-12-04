import type { Types } from 'mongoose';
import type { IAuditActor } from '../db/sheetAudit/sheetAudit.d';
import { connectDB } from '../lib/db';
import { toItemView, type IItemView } from '../lib/itemCatalog';
import {
  backpackLeftover,
  planLegacySheet,
  type ILegacyProposal,
} from '../lib/legacyItemParser';
import {
  addToInventory,
  lineKey,
  readInventory,
  readSlot,
  slotLabel,
  SLOT_KEYS,
  type IInventoryLine,
} from '../lib/sheetItems';
import { recordAudit } from './sheetAudit';
import { loadSnapshots, prepareEquipmentWrite } from './sheetEquipment';

/**
 * Converte o texto de itens das fichas antigas em itens do catálogo, usando o
 * leitor de lib/legacyItemParser.ts. Por padrão só planeja (dry-run). Ao
 * aplicar: nunca sobrescreve espaço ocupado, nunca duplica o que a ficha já
 * tem, grava só `equipment` pelo caminho validado e condiciona a escrita ao
 * `updatedAt` lido. Na dúvida a linha fica no texto e o motivo vai ao relatório.
 */

type Raw = Record<string, unknown>;

export const CONVERT_ACTOR: IAuditActor = {
  username: 'Conversão de itens',
  role: 'script',
  isStaff: true,
  isOwner: false,
};

export interface ISheetReport {
  playerId: string;
  name: string;
  /** Conversões a gravar: "Cabeça ← Elmo +2", "Inventário ← Poção ×3". */
  applied: string[];
  /** Já estava na ficha com a mesma quantidade: só sai do texto. */
  alreadyThere: string[];
  /** Ficou no texto, com o motivo. */
  skipped: string[];
  /** Linhas que continuam nas Anotações. */
  notes: string[];
  changed: boolean;
  status: 'unchanged' | 'planned' | 'applied' | 'conflict' | 'error';
  error?: string;
}

interface IStep {
  proposal: ILegacyProposal;
  kind: 'apply' | 'dup' | 'skip';
  why?: string;
}

const label = (p: ILegacyProposal) =>
  `${p.itemName}${p.refine ? ` +${p.refine}` : ''}${p.customName ? ` "${p.customName}"` : ''}${p.qty > 1 ? ` ×${p.qty}` : ''}`;
const where = (p: ILegacyProposal) =>
  p.target === 'inventory' ? 'Inventário' : slotLabel(p.target);

/** O que a ficha já tem do item, para não duplicar. */
function haveOf(eq: Raw, p: ILegacyProposal) {
  let same = 0;
  let other = 0;
  const probe = {
    itemId: p.match!,
    refine: p.refine,
    customName: p.customName,
  };
  for (const slot of SLOT_KEYS) {
    const read = readSlot(eq[slot]);
    if (read.kind !== 'copy' || read.copy.itemId !== p.match) continue;
    if (lineKey({ ...read.copy }) === lineKey(probe)) same += 1;
    else other += 1;
  }
  for (const line of readInventory(eq.inventory)) {
    if (line.itemId !== p.match) continue;
    if (lineKey(line) === lineKey(probe)) same += line.qty;
    else other += line.qty;
  }
  return { same, other };
}

/** Decide, entrada por entrada, o que grava, o que já está lá e o que fica. */
function decide(eq: Raw, proposals: ILegacyProposal[]): IStep[] {
  const steps: IStep[] = proposals
    .filter((p) => p.target !== 'notes' && p.match)
    .map((proposal) => ({ proposal, kind: 'apply' as const }));
  const skip = (s: IStep, why: string) => {
    s.kind = 'skip';
    s.why = why;
  };

  for (const s of steps) {
    const p = s.proposal;
    const have = haveOf(eq, p);
    if (have.other > 0 && have.same === 0) {
      skip(s, 'a ficha já tem o item com outro refino ou nome próprio');
    } else if (have.same > 0) {
      if (have.same === p.qty) s.kind = 'dup';
      else skip(s, `a ficha já tem ×${have.same} e o texto diz ×${p.qty}`);
    }
  }

  // Um espaço com texto antigo só vira cópia se o texto dele sai inteiro.
  let again = true;
  while (again) {
    again = false;
    const clearable = new Set<string>();
    for (const slot of SLOT_KEYS) {
      if (readSlot(eq[slot]).kind !== 'legacy') continue;
      const own = proposals.filter((p) => p.source === slot);
      const ok =
        own.length > 0 &&
        own.every((p) =>
          steps.some((s) => s.proposal === p && s.kind !== 'skip')
        );
      if (ok) clearable.add(slot);
    }
    for (const s of steps) {
      const p = s.proposal;
      if (s.kind !== 'apply' || p.target === 'inventory') continue;
      const read = readSlot(eq[p.target]);
      if (read.kind === 'copy') {
        skip(s, `${slotLabel(p.target)} já está ocupado por outro item`);
        again = true;
      } else if (read.kind === 'legacy' && !clearable.has(p.target)) {
        skip(s, `${slotLabel(p.target)} tem texto antigo que não sai inteiro`);
        again = true;
      }
    }
    // Entrada de espaço antigo cujo irmão ficou: o espaço fica com tudo.
    for (const s of steps) {
      const p = s.proposal;
      if (s.kind === 'skip' || p.source === 'backpack') continue;
      if (!clearable.has(p.source)) {
        skip(s, `${slotLabel(p.source)} tem texto antigo que não sai inteiro`);
        again = true;
      }
    }
  }
  return steps;
}

/** Planeja (e, se `apply`, grava) a conversão de UMA ficha. */
export async function convertSheet(
  raw: Raw,
  items: readonly IItemView[],
  options: {
    apply: boolean;
    onBackup?: (raw: Raw) => void | Promise<void>;
  }
): Promise<ISheetReport> {
  const playerId = String(raw._id);
  const report: ISheetReport = {
    playerId,
    name: String(raw.name ?? '(sem nome)'),
    applied: [],
    alreadyThere: [],
    skipped: [],
    notes: [],
    changed: false,
    status: 'unchanged',
  };
  const eq = (raw.equipment ?? {}) as Raw;
  const backpack = typeof eq.backpack === 'string' ? eq.backpack : '';

  // Planeja só pelo texto: o que a ficha já montou entra na conferência abaixo.
  const textual: Raw = {};
  for (const slot of SLOT_KEYS) {
    if (readSlot(eq[slot]).kind === 'legacy') textual[slot] = eq[slot];
  }
  const plan = planLegacySheet({ ...textual, backpack }, items);
  const steps = decide(eq, plan.proposals);
  const byProposal = new Map(steps.map((s) => [s.proposal, s]));

  for (const s of steps) {
    const p = s.proposal;
    if (s.kind === 'apply') report.applied.push(`${where(p)} ← ${label(p)}`);
    else if (s.kind === 'dup') {
      report.alreadyThere.push(`${label(p)} (texto "${p.raw}")`);
    } else report.skipped.push(`${label(p)} (texto "${p.raw}"): ${s.why}`);
  }
  for (const p of plan.proposals) {
    if (p.target === 'notes') report.notes.push(p.raw);
  }

  // Monta o equipment novo.
  const slotsOut: Raw = {};
  let inventory: IInventoryLine[] = readInventory(eq.inventory);
  const snapshots = await loadSnapshots(
    steps.filter((s) => s.kind === 'apply').map((s) => s.proposal.match!)
  );
  for (const s of steps) {
    if (s.kind !== 'apply') continue;
    const p = s.proposal;
    if (p.target === 'inventory') {
      const snapshot = snapshots.get(p.match!);
      if (!snapshot) {
        report.status = 'error';
        report.error = `item ${p.itemName} não está no catálogo`;
        return report;
      }
      inventory = addToInventory(inventory, {
        itemId: p.match!,
        snapshot,
        qty: p.qty,
        refine: p.refine,
        customName: p.customName,
      });
    } else {
      slotsOut[p.target] = {
        itemId: p.match,
        refine: p.refine,
        ...(p.customName ? { customName: p.customName } : {}),
      };
    }
  }
  // Espaço de texto antigo cujas entradas saíram todas e que nada preencheu.
  for (const slot of SLOT_KEYS) {
    if (readSlot(eq[slot]).kind !== 'legacy' || slot in slotsOut) continue;
    const own = plan.proposals.filter((p) => p.source === slot);
    if (
      own.length > 0 &&
      own.every((p) => byProposal.get(p) && byProposal.get(p)!.kind !== 'skip')
    ) {
      slotsOut[slot] = null;
    }
  }

  const goes = new Set(
    steps.filter((s) => s.kind !== 'skip').map((s) => s.proposal)
  );
  const nextBackpack = backpackLeftover(backpack, plan.proposals, goes);

  const incoming: Raw = { ...slotsOut };
  if (
    steps.some((s) => s.kind === 'apply' && s.proposal.target === 'inventory')
  ) {
    incoming.inventory = inventory.map((l) => ({
      itemId: l.itemId,
      qty: l.qty,
      ...(l.refine ? { refine: l.refine } : {}),
      ...(l.customName ? { customName: l.customName } : {}),
    }));
  }
  if (nextBackpack !== backpack) incoming.backpack = nextBackpack;

  if (Object.keys(incoming).length === 0) return report;

  const update: Raw = { equipment: incoming };
  try {
    await prepareEquipmentWrite(eq, update);
  } catch (error) {
    report.status = 'error';
    report.error = (error as Error).message;
    return report;
  }
  const nextEquipment = update.equipment as Raw;
  if (JSON.stringify(nextEquipment) === JSON.stringify(eq)) return report;

  report.changed = true;
  report.status = 'planned';
  if (!options.apply) return report;

  await options.onBackup?.(raw);
  const mongoose = (await connectDB()) as typeof import('mongoose');
  const filter: Raw = { _id: raw._id as Types.ObjectId };
  filter.updatedAt = raw.updatedAt ?? { $exists: false };
  const result = await mongoose.connection
    .db!.collection('players')
    .updateOne(filter, {
      $set: { equipment: nextEquipment, updatedAt: new Date() },
    });
  if (result.matchedCount === 0) {
    report.status = 'conflict';
    report.error = 'a ficha mudou durante a leitura';
    return report;
  }
  const after = (await mongoose.connection
    .db!.collection('players')
    .findOne({ _id: raw._id as Types.ObjectId })) as Raw | null;
  await recordAudit(
    raw._id,
    raw,
    after,
    CONVERT_ACTOR,
    'legacy-items-convert',
    {
      reason: 'Conversão do texto de itens das fichas antigas',
    }
  );
  report.status = 'applied';
  return report;
}

/** Itens do catálogo como o leitor os espera (só leitura). */
export async function loadCatalog(): Promise<IItemView[]> {
  const mongoose = (await connectDB()) as typeof import('mongoose');
  const docs = await mongoose.connection
    .db!.collection('items')
    .find({})
    .toArray();
  return docs.map((d) => toItemView(d as Raw, false));
}

/** Converte todas as fichas (ou só as de `playerIds`). */
export async function convertAll(options: {
  apply: boolean;
  playerIds?: string[];
  onBackup?: (raw: Raw) => void | Promise<void>;
}): Promise<ISheetReport[]> {
  const mongoose = (await connectDB()) as typeof import('mongoose');
  const items = await loadCatalog();
  const players = (await mongoose.connection
    .db!.collection('players')
    .find({})
    .sort({ name: 1 })
    .toArray()) as Raw[];
  const out: ISheetReport[] = [];
  for (const raw of players) {
    if (options.playerIds && !options.playerIds.includes(String(raw._id))) {
      continue;
    }
    out.push(await convertSheet(raw, items, options));
  }
  return out;
}
