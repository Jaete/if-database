/**
 * Prévia da conversão do texto de itens das fichas antigas, SÓ LEITURA: lê as
 * fichas e o catálogo (find, nunca update/insert/delete), roda o leitor de
 * lib/legacyItemParser.ts e escreve `itens-fichas-preview.md` na raiz. Nada é
 * gravado no banco. Roda com `npm run preview:legacyitems`.
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { connectDB } from '../lib/db';
import { toItemView, type IItemView } from '../lib/itemCatalog';
import {
  planLegacySheet,
  type ILegacyPlan,
  type ILegacyProposal,
} from '../lib/legacyItemParser';
import {
  readInventory,
  readSlot,
  slotLabel,
  SLOT_KEYS,
} from '../lib/sheetItems';

type Raw = Record<string, unknown>;

const cell = (text: unknown) =>
  String(text ?? '—')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, ' ')
    .trim() || '—';

const pct = (n: number) => `${Math.round(n * 100)}%`;

const target = (p: ILegacyProposal) =>
  p.target === 'notes'
    ? 'Anotações'
    : p.target === 'inventory'
      ? 'Inventário'
      : `${slotLabel(p.target)}${p.slotBasis === 'inferred' ? ' (inferido)' : ''}`;

const block = (text: string) =>
  `\`\`\`text\n${text.replace(/```/g, "'''")}\n\`\`\``;

function originalText(equipment: Raw): string[] {
  const out: string[] = [];
  for (const slot of SLOT_KEYS) {
    const read = readSlot(equipment[slot]);
    if (read.kind === 'legacy') {
      out.push(
        `**${slotLabel(slot)}** (texto antigo)\n${block(
          read.description ? `${read.name}\n${read.description}` : read.name
        )}`
      );
    } else if (read.kind === 'copy') {
      out.push(
        `**${slotLabel(slot)}**: já é item do catálogo (${read.copy.snapshot.name}${read.copy.refine ? ` +${read.copy.refine}` : ''})`
      );
    }
  }
  if (typeof equipment.backpack === 'string' && equipment.backpack.trim()) {
    out.push(`**Mochila / Anotações**\n${block(equipment.backpack)}`);
  }
  return out;
}

function proposalTable(proposals: ILegacyProposal[]): string {
  const rows = proposals.filter((p) => p.target !== 'notes');
  if (rows.length === 0) return '_Nada a converter com confiança suficiente._';
  const lines = [
    '| Texto | Destino | Item | Qtd | Refino | Nome próprio | Confiança | Motivo e avisos |',
    '| ----- | ------- | ---- | --- | ------ | ------------ | --------- | --------------- |',
  ];
  for (const p of rows) {
    const notes = [p.reason, ...p.warnings].join('; ');
    lines.push(
      `| ${cell(p.raw)} | ${target(p)} | ${cell(p.itemName)} | ${p.qty} | ${p.refine ? `+${p.refine}` : '—'} | ${cell(p.customName)} | ${pct(p.confidence)} (${p.band === 'high' ? 'alta' : 'dúvida'}) | ${cell(notes)} |`
    );
  }
  return lines.join('\n');
}

function leftoverList(proposals: ILegacyProposal[]): string {
  const rows = proposals.filter((p) => p.target === 'notes');
  if (rows.length === 0) return '_Tudo foi proposto._';
  return rows
    .map((p) => {
      const guess = p.candidates.length
        ? ` Palpites rejeitados: ${p.candidates.map((c) => `${c.name} (${pct(c.confidence)})`).join(', ')}.`
        : '';
      const warn = p.warnings.length
        ? ` Avisos: ${p.warnings.join('; ')}.`
        : '';
      return `- \`${p.raw.replace(/`/g, "'")}\` — ${p.reason}.${guess}${warn}`;
    })
    .join('\n');
}

interface IGabarito {
  slots: Record<string, string>;
  inventory: Record<string, number>;
}

function gabaritoOf(equipment: Raw): IGabarito {
  const slots: Record<string, string> = {};
  for (const slot of SLOT_KEYS) {
    const read = readSlot(equipment[slot]);
    if (read.kind === 'copy') {
      slots[slot] =
        `${read.copy.snapshot.name}${read.copy.refine ? ` +${read.copy.refine}` : ''}`;
    }
  }
  const inventory: Record<string, number> = {};
  for (const line of readInventory(equipment.inventory)) {
    inventory[line.snapshot.name] =
      (inventory[line.snapshot.name] ?? 0) + line.qty;
  }
  return { slots, inventory };
}

function compare(plan: ILegacyPlan, gabarito: IGabarito): string[] {
  const lines: string[] = [];
  const mineSlots: Record<string, string> = {};
  const mineInv: Record<string, number> = {};
  for (const p of plan.proposals) {
    if (p.target === 'notes' || !p.itemName || p.confidence < 0.7) continue;
    if (p.target === 'inventory') {
      mineInv[p.itemName] = (mineInv[p.itemName] ?? 0) + p.qty;
    } else {
      mineSlots[p.target] = `${p.itemName}${p.refine ? ` +${p.refine}` : ''}`;
    }
  }
  for (const slot of new Set([
    ...Object.keys(mineSlots),
    ...Object.keys(gabarito.slots),
  ])) {
    if (mineSlots[slot] === gabarito.slots[slot]) {
      lines.push(`- ${slotLabel(slot)}: igual (${mineSlots[slot]}).`);
    } else {
      lines.push(
        `- ${slotLabel(slot)}: usuário \`${gabarito.slots[slot] ?? '(vazio)'}\`, leitor \`${mineSlots[slot] ?? '(vazio)'}\`.`
      );
    }
  }
  for (const name of new Set([
    ...Object.keys(mineInv),
    ...Object.keys(gabarito.inventory),
  ])) {
    const a = gabarito.inventory[name];
    const b = mineInv[name];
    if (a === b) lines.push(`- Inventário ${name}: igual (×${a}).`);
    else {
      lines.push(
        `- Inventário ${name}: usuário ${a === undefined ? 'não pôs' : `×${a}`}, leitor ${b === undefined ? 'não propôs' : `×${b}`}.`
      );
    }
  }
  return lines;
}

async function main() {
  const mongoose = (await connectDB()) as typeof import('mongoose');
  const db = mongoose.connection.db!;
  const itemDocs = await db.collection('items').find({}).toArray();
  const items: IItemView[] = itemDocs.map((d) => toItemView(d as Raw, false));
  const players = await db
    .collection('players')
    .find({})
    .sort({ name: 1 })
    .toArray();

  const out: string[] = [];
  const total = { high: 0, doubt: 0, notes: 0, entries: 0 };
  const sections: string[] = [];

  for (const player of players) {
    const equipment = (player.equipment ?? {}) as Raw;
    const texts = originalText(equipment);
    const title = `${player.name ?? '(sem nome)'}${player.class ? ` — ${player.class} ${player.level ?? ''}` : ''}${player.status ? ` [${player.status}]` : ''}`;
    const hasText =
      typeof equipment.backpack === 'string'
        ? equipment.backpack.trim().length > 0
        : false;
    const hasSlotText = SLOT_KEYS.some(
      (s) => readSlot(equipment[s]).kind === 'legacy'
    );
    if (!hasText && !hasSlotText) {
      sections.push(
        `## ${title}\n\n_Sem texto antigo de itens._ \`${String(player._id)}\`\n`
      );
      continue;
    }

    const isMercurio = String(player.name ?? '').startsWith('Mercúrio');
    // Para o Mercúrio, que já tem itens montados, a prévia parte do texto
    // sozinho e depois se compara ao que a staff fez.
    const plan = planLegacySheet(
      isMercurio ? { backpack: equipment.backpack } : equipment,
      items
    );
    for (const p of plan.proposals) {
      total.entries += 1;
      if (p.target === 'notes') total.notes += 1;
      else if (p.band === 'high') total.high += 1;
      else total.doubt += 1;
    }

    const parts = [`## ${title}`, '', `Ficha \`${String(player._id)}\`.`, ''];
    parts.push('### Texto original', '', ...texts.flatMap((t) => [t, '']));
    parts.push('### Proposta', '', proposalTable(plan.proposals), '');
    parts.push('### Fica nas Anotações', '', leftoverList(plan.proposals), '');
    parts.push(
      '### Anotações depois da conversão',
      '',
      plan.backpackAfter ? block(plan.backpackAfter) : '_Vazia._',
      ''
    );
    if (isMercurio) {
      parts.push(
        '### Comparação com o que a staff montou à mão',
        '',
        ...compare(plan, gabaritoOf(equipment)),
        ''
      );
    }
    sections.push(parts.join('\n'));
  }

  out.push(
    '# Itens das fichas antigas — preview',
    '',
    '> Gerado por `scripts/legacyItemsPreview.ts`. **Nada foi gravado no banco.**',
    '',
    '## Resumo',
    '',
    '| Entradas lidas | Confiança alta | Dúvida | Ficam nas Anotações |',
    '| -------------- | -------------- | ------ | ------------------- |',
    `| ${total.entries} | ${total.high} | ${total.doubt} | ${total.notes} |`,
    '',
    'Alta = 90% ou mais; dúvida = 70% a 89% (a staff confere); abaixo disso a entrada não casa e fica nas Anotações. Destino "(inferido)" é espaço deduzido pelo tipo, sem rótulo no texto.',
    '',
    ...sections
  );
  fs.writeFileSync(
    path.join(process.cwd(), 'itens-fichas-preview.md'),
    out.join('\n')
  );
  console.log(
    `${players.length} fichas · ${total.entries} entradas · ${total.high} alta · ${total.doubt} dúvida · ${total.notes} nas Anotações`
  );
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
