import type {
  IGrimoireSpell,
  IItemArmorClass,
  ItemEffect,
  ItemKind,
} from '../services/itemTopic.service';
import type { IItemWeapon, ItemSlot } from '../db/items/item.d';
import type { ICatalog, IItemView } from './itemCatalog';
import type { CellValue } from './itemColumns';
import {
  armorText,
  effectText,
  formDamageText,
  validModes,
  validTwoHand,
  withTierBonus,
} from './itemFormat';

/**
 * Itens na ficha do jogador: o que cada espaço de equipamento e o inventário
 * guardam, e as regras que os cercam (espaço permitido, duas mãos, refino,
 * quantidade, pacote). Puro, sem banco nem React: o servidor confere com isto
 * o que chega, a tela monta o rascunho com isto, e os testes cobrem.
 *
 * Cada cópia guarda um retrato completo do item (`snapshot`) tirado do
 * catálogo no momento de equipar ou adicionar. A ficha nunca depende do
 * catálogo para mostrar a cópia; o `itemId` só diz de onde ela veio.
 */

export const MAX_REFINE = 9;
export const MAX_CUSTOM_NAME = 40;
// Teto de sanidade, não regra de jogo: não há limite de pilha.
export const MAX_QTY = 999_999;
export const MAX_LINES = 300;

/** Os 8 espaços na ordem do boneco (esquerda, direita, linha a linha). */
export const SHEET_SLOTS: readonly { key: ItemSlot; label: string }[] = [
  { key: 'head', label: 'Cabeça' },
  { key: 'accessory1', label: 'Acessório I' },
  { key: 'torso', label: 'Torso' },
  { key: 'accessory2', label: 'Acessório II' },
  { key: 'hand', label: 'Mão principal' },
  { key: 'offhand', label: 'Mão secundária' },
  { key: 'legs', label: 'Pernas' },
  { key: 'feet', label: 'Pés' },
];

export const SLOT_KEYS: readonly ItemSlot[] = SHEET_SLOTS.map((s) => s.key);

export const slotLabel = (slot: string): string =>
  SHEET_SLOTS.find((s) => s.key === slot)?.label ?? slot;

// ─── Formas guardadas ──────────────────────────────────────────────────────

/** Um efeito com nome ("Perseguidora") já com o texto, para a cópia ser só dela. */
export interface INamedEffect {
  key: string;
  scope: string;
  name: string;
  description: string;
  // Mecânica lida do texto (dano extra, modificador de CA…). Cópia antiga não
  // tem o campo: vale `[]`.
  mechanics?: ItemEffect[];
}

export interface IItemSnapshot {
  name: string;
  slug: string;
  kind: ItemKind;
  categoryKey: string;
  categoryName: string;
  tier: string | null;
  // O +N que o tier já embute; o refino da cópia soma a ele.
  enhancementBonus: number | null;
  price: number | null;
  availability: number | null;
  description: string | null;
  icon: string | null;
  // Arte da categoria, que vale quando o item não tem ícone próprio.
  banner: string | null;
  slots: ItemSlot[];
  twoHanded: boolean;
  properties: string[];
  weapon: IItemWeapon | null;
  armor: IItemArmorClass | null;
  target: string | null;
  extra: Record<string, CellValue>;
  packSize: number | null;
  effects: ItemEffect[];
  namedEffects: INamedEffect[];
  notes: string[];
  // Feitiços do grimório e conteúdo do item.
  contents: IGrimoireSpell[] | null;
}

/** O que um espaço guarda. */
export interface ISlotCopy {
  itemId: string;
  snapshot: IItemSnapshot;
  refine: number;
  customName?: string;
}

/** Uma linha do inventário. `refine` e `customName` só existem quando há. */
export interface IInventoryLine {
  itemId: string;
  snapshot: IItemSnapshot;
  qty: number;
  refine?: number;
  customName?: string;
}

/** Espaço de ficha antiga: texto cru ou { name, description }. */
export type ILegacyItem = string | { name?: string; description?: string };

// ─── Leitura ───────────────────────────────────────────────────────────────

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const OBJECT_ID = /^[0-9a-f]{24}$/i;

export const isItemId = (value: unknown): value is string =>
  typeof value === 'string' && OBJECT_ID.test(value);

/** Uma cópia como veio do banco: o que não é `itemId` e retrato ainda é texto cru. */
interface ICopyLike {
  itemId: string;
  snapshot: IItemSnapshot;
  refine?: unknown;
  customName?: unknown;
  qty?: unknown;
}

/** Uma cópia (espaço ou linha): tem `itemId` e um retrato com nome. */
export const isCopy = (raw: unknown): raw is ICopyLike =>
  isRecord(raw) &&
  typeof raw.itemId === 'string' &&
  isRecord(raw.snapshot) &&
  typeof raw.snapshot.name === 'string';

export type SlotRead =
  | { kind: 'empty' }
  | { kind: 'copy'; copy: ISlotCopy }
  | { kind: 'legacy'; name: string; description?: string };

/** O que há num espaço: cópia do catálogo, texto de ficha antiga ou nada. */
export function readSlot(raw: unknown): SlotRead {
  if (isCopy(raw)) {
    const refine = Number.isInteger(raw.refine) ? Number(raw.refine) : 0;
    const customName =
      typeof raw.customName === 'string' && raw.customName.trim()
        ? raw.customName.trim()
        : undefined;
    return {
      kind: 'copy',
      copy: {
        itemId: raw.itemId,
        snapshot: raw.snapshot,
        refine: Math.min(Math.max(refine, 0), MAX_REFINE),
        customName,
      },
    };
  }
  if (typeof raw === 'string') {
    const name = raw.trim();
    return name ? { kind: 'legacy', name } : { kind: 'empty' };
  }
  if (isRecord(raw) && typeof raw.name === 'string' && raw.name.trim()) {
    return {
      kind: 'legacy',
      name: raw.name.trim(),
      description:
        typeof raw.description === 'string' ? raw.description : undefined,
    };
  }
  return { kind: 'empty' };
}

/** As linhas do inventário, já sem o que não é linha. */
export function readInventory(raw: unknown): IInventoryLine[] {
  if (!Array.isArray(raw)) return [];
  const out: IInventoryLine[] = [];
  for (const entry of raw) {
    if (!isCopy(entry)) continue;
    const qty = Number.isInteger(entry.qty) ? Number(entry.qty) : 0;
    const refine = Number.isInteger(entry.refine) ? Number(entry.refine) : 0;
    const customName =
      typeof entry.customName === 'string' && entry.customName.trim()
        ? entry.customName.trim()
        : undefined;
    out.push({
      itemId: entry.itemId,
      snapshot: entry.snapshot,
      qty,
      ...(refine > 0 ? { refine } : {}),
      ...(customName ? { customName } : {}),
    });
  }
  return out;
}

// ─── Texto ─────────────────────────────────────────────────────────────────

export const copyTitle = (c: {
  snapshot: IItemSnapshot;
  customName?: string;
}) => c.customName || c.snapshot.name;

/** "Vésper (Killer Bow +2)" ou "Killer Bow +2". */
export const copyLabel = (c: {
  snapshot: IItemSnapshot;
  refine?: number;
  customName?: string;
}) => {
  const base = `${c.snapshot.name}${c.refine ? ` +${c.refine}` : ''}`;
  return c.customName ? `${c.customName} (${base})` : base;
};

/** O que cada espaço mostra na auditoria: o rótulo, ou o texto de ficha antiga. */
export function describeSlot(raw: unknown): string | null {
  const read = readSlot(raw);
  if (read.kind === 'copy') return copyLabel(read.copy);
  if (read.kind === 'legacy') return read.name;
  return null;
}

/** Soma o refino a uma fórmula: "12" vira "14"; "d12 + DES + 1" vira "… + 2". */
export function withRefine(text: string, refine: number): string {
  if (!text || refine <= 0) return text;
  return /^\d+$/.test(text.trim())
    ? String(Number(text) + refine)
    : `${text} + ${refine}`;
}

/** Dano da arma, com o refino da cópia (e a forma de 2 mãos, se houver). */
export const damageOf = (
  snapshot: Pick<IItemSnapshot, 'weapon' | 'tier'>,
  refine = 0
): string => {
  const weapon = snapshot.weapon;
  if (!weapon) return '';
  // Armas com modos: "Ida 1d6 · Volta 1d4".
  const modes = validModes(weapon.modes);
  if (modes) {
    return modes
      .map(
        (m) =>
          `${m.label} ${withRefine(formDamageText(withTierBonus(m.damage, snapshot.tier)), refine)}`
      )
      .join(' · ');
  }
  const one = withRefine(
    formDamageText(withTierBonus(weapon.damage, snapshot.tier)),
    refine
  );
  // Versátil com forma própria de 2 mãos: mostra as duas ("1d8+1 / 1d10+1").
  const two = validTwoHand(weapon.twoHand);
  const twoText = two
    ? withRefine(formDamageText(withTierBonus(two, snapshot.tier)), refine)
    : '';
  return twoText && twoText !== one ? `${one} / ${twoText}` : one;
};

/** CA da peça, com o refino da cópia ("+2" num escudo; "12 + DES" numa veste). */
export const armorOf = (
  snapshot: Pick<IItemSnapshot, 'armor'>,
  refine = 0
): string =>
  snapshot.armor ? withRefine(armorText(snapshot.armor), refine) : '';

/**
 * O bônus mostrado do item: arma = `damage.bonus` + refino; armadura =
 * `armor.bonus` + refino; escudo = só o refino (o +2 é a CA, não bônus). O
 * `enhancementBonus` não entra: vale null em linhas inteiras e 2 em todo escudo.
 */
export const bonusOf = (
  snapshot: Pick<IItemSnapshot, 'kind' | 'weapon' | 'armor'>,
  refine = 0
): number => {
  if (snapshot.kind === 'shield') return refine;
  if (snapshot.weapon) return snapshot.weapon.damage.bonus + refine;
  if (snapshot.armor) return snapshot.armor.bonus + refine;
  return refine;
};

/**
 * A linha de regra de uma cópia: o número que se consulta em combate (dano ou
 * CA) ou o efeito curto. Vazia quando o item não tem nenhum dos dois.
 */
export function ruleLine(
  snapshot: Pick<IItemSnapshot, 'tier' | 'weapon' | 'armor' | 'effects'>,
  refine = 0
): string {
  const damage = damageOf(snapshot, refine);
  if (damage) return damage;
  const armor = armorOf(snapshot, refine);
  if (armor) return `CA ${armor}`;
  const effect = snapshot.effects.find((e) => e.type !== 'ref');
  if (effect) return effectText(effect);
  const named = snapshot.effects.find((e) => e.type === 'ref');
  if (named && named.type === 'ref') return named.name;
  return '';
}

// ─── Equipável, pacote, serviço ────────────────────────────────────────────

/** Só o que tem espaço se equipa, e só o que se equipa tem refino. */
export const isEquippable = (snapshot: Pick<IItemSnapshot, 'slots'>): boolean =>
  snapshot.slots.length > 0;

/** Quanto entra de uma vez pelo catálogo: o pacote da munição, ou 1. */
export const packOf = (snapshot: Pick<IItemSnapshot, 'packSize'>): number =>
  snapshot.packSize && snapshot.packSize > 1 ? snapshot.packSize : 1;

/** Serviço (refeição, passagem, hospedagem) não é coisa que se carrega. */
export const isService = (snapshot: Pick<IItemSnapshot, 'kind'>): boolean =>
  snapshot.kind === 'service';

/** A arma é Versátil ("Versátil (2d6)"): pede as duas mãos para o dano maior. */
export const isVersatile = (snapshot: Pick<IItemSnapshot, 'properties'>) =>
  snapshot.properties.some((p) =>
    /^versatil/.test(
      p
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase()
    )
  );

/**
 * O espaço aceita o item: está nos `slots` dele. Duas mãos só na principal; na
 * secundária cabe escudo ou arma de uma mão que não seja Versátil (duas armas).
 */
export function fitsSlot(
  snapshot: Pick<IItemSnapshot, 'slots' | 'twoHanded' | 'kind' | 'properties'>,
  slot: ItemSlot
): boolean {
  if (slot === 'offhand') {
    if (snapshot.twoHanded) return false;
    if (snapshot.kind === 'weapon') {
      if (isVersatile(snapshot)) return false;
      return snapshot.slots.includes('hand') || snapshot.slots.includes(slot);
    }
    return snapshot.slots.includes(slot);
  }
  return snapshot.slots.includes(slot);
}

// ─── Retrato do catálogo ───────────────────────────────────────────────────

/** O item do catálogo como a cópia o guarda. */
export function buildSnapshot(
  item: IItemView,
  banner: string | null,
  namedEffects: INamedEffect[]
): IItemSnapshot {
  return {
    name: item.name,
    slug: item.slug,
    kind: item.kind,
    categoryKey: item.categoryKey,
    categoryName: item.categoryName,
    tier: item.tier,
    enhancementBonus: item.enhancementBonus,
    price: item.price,
    availability: item.availability,
    description: item.description,
    icon: item.icon,
    banner,
    slots: [...item.slots],
    twoHanded: item.twoHanded,
    properties: [...item.properties],
    weapon: item.weapon,
    armor: item.armor,
    target: item.target,
    extra: { ...item.extra },
    packSize: item.packSize,
    effects: [...item.effects],
    namedEffects,
    notes: [...item.notes],
    contents: item.contents ? [...item.contents] : null,
  };
}

/**
 * O retrato de um item a partir do catálogo que o cliente baixou (a arte da
 * categoria e os textos dos efeitos nomeados). O servidor refaz o seu; este
 * serve à prévia na bandeja e ao rascunho.
 */
export function snapshotFromCatalog(
  catalog: Pick<ICatalog, 'categories' | 'effects'>,
  item: IItemView
): IItemSnapshot {
  const banner =
    catalog.categories.find((c) => c._id === item.categoryId)?.banner ?? null;
  const named = item.effects.flatMap((e): INamedEffect[] => {
    if (e.type !== 'ref' || !e.effectId) return [];
    const def = catalog.effects.find((d) => d.key === e.effectId);
    return def
      ? [
          {
            key: def.key,
            scope: def.scope,
            name: def.name,
            description: def.description,
            mechanics: [...def.mechanics],
          },
        ]
      : [];
  });
  return buildSnapshot(item, banner, named);
}

// ─── O espaço ocupado e a troca ────────────────────────────────────────────

export type Equipment = Partial<Record<ItemSlot, unknown>>;

/** A arma de duas mãos que ocupa a mão secundária, se for o caso. */
export function twoHandedHolder(equipment: Equipment): ISlotCopy | null {
  const hand = readSlot(equipment.hand);
  return hand.kind === 'copy' && hand.copy.snapshot.twoHanded
    ? hand.copy
    : null;
}

export interface IEquipPlan {
  /** O equipamento depois da troca (só as chaves dos espaços). */
  equipment: Equipment;
  /** O que sai: de qual espaço, e a cópia (ficha antiga só tem o nome). */
  leaving: { from: ItemSlot; copy: ISlotCopy | null; label: string }[];
  warnings: string[];
}

/**
 * Equipar `copy` em `slot`. Arma de duas mãos ocupa a mão principal e esvazia
 * a secundária; equipar na secundária com uma arma de duas mãos na principal
 * tira a arma. O que sai é devolvido para a bandeja decidir o destino.
 */
export function planEquip(
  equipment: Equipment,
  slot: ItemSlot,
  copy: ISlotCopy
): IEquipPlan {
  const next: Equipment = { ...equipment };
  const leaving: IEquipPlan['leaving'] = [];
  const warnings: string[] = [];

  const take = (from: ItemSlot) => {
    const read = readSlot(next[from]);
    if (read.kind === 'copy') {
      leaving.push({ from, copy: read.copy, label: copyLabel(read.copy) });
    } else if (read.kind === 'legacy') {
      leaving.push({ from, copy: null, label: read.name });
    }
    next[from] = null;
  };

  if (copy.snapshot.twoHanded) {
    take('hand');
    const off = readSlot(next.offhand);
    if (off.kind !== 'empty') {
      take('offhand');
      const who = off.kind === 'copy' ? copyTitle(off.copy) : off.name;
      warnings.push(
        `${copy.snapshot.name} usa as duas mãos: ${who} sai da mão secundária.`
      );
    }
    next.hand = copy;
    return { equipment: next, leaving, warnings };
  }

  if (slot === 'offhand') {
    const holder = twoHandedHolder(next);
    if (holder) {
      take('hand');
      warnings.push(
        `${copyTitle(holder)} usa as duas mãos e sai da mão principal.`
      );
    }
  }
  take(slot);
  next[slot] = copy;
  return { equipment: next, leaving, warnings };
}

// ─── Inventário ────────────────────────────────────────────────────────────

/** Duas linhas são a mesma quando item, refino e nome próprio coincidem. */
export const lineKey = (line: {
  itemId: string;
  refine?: number;
  customName?: string;
}): string => `${line.itemId}|${line.refine || 0}|${line.customName ?? ''}`;

/**
 * Põe uma cópia no inventário. Peça igual (mesmo item, refino e nome) soma na
 * linha que já existe; uma com refino ou nome próprio vira linha separada.
 */
export function addToInventory(
  lines: readonly IInventoryLine[],
  entry: {
    itemId: string;
    snapshot: IItemSnapshot;
    qty?: number;
    refine?: number;
    customName?: string;
  }
): IInventoryLine[] {
  const qty = entry.qty ?? 1;
  const incoming: IInventoryLine = {
    itemId: entry.itemId,
    snapshot: entry.snapshot,
    qty,
    ...(entry.refine ? { refine: entry.refine } : {}),
    ...(entry.customName ? { customName: entry.customName } : {}),
  };
  const key = lineKey(incoming);
  const at = lines.findIndex((l) => lineKey(l) === key);
  if (at === -1) return [...lines, incoming];
  return lines.map((l, i) =>
    i === at ? { ...l, qty: Math.max(0, l.qty) + qty } : l
  );
}

/** Ajusta a quantidade de uma linha; 0 a deixa no rascunho como "sai ao salvar". */
export function setLineQty(
  lines: readonly IInventoryLine[],
  key: string,
  qty: number
): IInventoryLine[] {
  const safe = Number.isFinite(qty) ? Math.max(0, Math.floor(qty)) : 0;
  return lines.map((l) => (lineKey(l) === key ? { ...l, qty: safe } : l));
}

export type InventoryGroup =
  | 'copy'
  | 'consumable'
  | 'ammo'
  | 'gear'
  | 'book'
  | 'other';

export const INVENTORY_GROUPS: readonly {
  key: InventoryGroup;
  label: string;
}[] = [
  { key: 'consumable', label: 'Consumíveis' },
  { key: 'ammo', label: 'Munição' },
  { key: 'gear', label: 'Kits e equipamento' },
  { key: 'book', label: 'Livros' },
  { key: 'copy', label: 'Peças guardadas' },
  { key: 'other', label: 'Outros' },
];

export function groupOf(line: IInventoryLine): InventoryGroup {
  if (line.refine || line.customName) return 'copy';
  const { kind } = line.snapshot;
  if (kind === 'grimoire') return 'book';
  if (isEquippable(line.snapshot)) return 'copy';
  if (kind === 'consumable' || kind === 'thrown') return 'consumable';
  if (kind === 'ammo') return 'ammo';
  if (kind === 'kit' || kind === 'gear' || kind === 'misc') return 'gear';
  return 'other';
}

// ─── Mover entre a mochila e os espaços ────────────────────────────────────

/** Os espaços onde o item cabe: só eles aparecem como opção ao equipar. */
export const slotsFor = (
  snapshot: Pick<IItemSnapshot, 'slots' | 'twoHanded' | 'kind' | 'properties'>
): ItemSlot[] =>
  isService(snapshot as Pick<IItemSnapshot, 'kind'>)
    ? []
    : SLOT_KEYS.filter((slot) => fitsSlot(snapshot, slot));

export interface IMovePlan {
  equipment: Equipment;
  inventory: IInventoryLine[];
  warnings: string[];
}

/** Devolve ao inventário o que a troca tirou dos espaços. */
const stowLeaving = (
  lines: IInventoryLine[],
  leaving: IEquipPlan['leaving']
): IInventoryLine[] => {
  let next = lines;
  for (const { copy } of leaving) {
    if (!copy) continue;
    next = addToInventory(next, {
      itemId: copy.itemId,
      snapshot: copy.snapshot,
      qty: 1,
      refine: copy.refine,
      customName: copy.customName,
    });
  }
  return next;
};

/**
 * Equipar uma unidade de uma linha do inventário. A linha perde 1 (fica em 0,
 * que sai ao salvar), a cópia leva refino e nome próprio, e o que estava no
 * espaço (mais a arma de duas mãos que libera a secundária) volta para o
 * inventário. `null` quando o espaço não aceita o item ou a linha está vazia.
 */
export function planEquipFromInventory(
  equipment: Equipment,
  lines: readonly IInventoryLine[],
  key: string,
  slot: ItemSlot
): IMovePlan | null {
  const line = lines.find((l) => lineKey(l) === key);
  if (!line || line.qty <= 0 || !fitsSlot(line.snapshot, slot)) return null;
  const copy: ISlotCopy = {
    itemId: line.itemId,
    snapshot: line.snapshot,
    refine: line.refine ?? 0,
    ...(line.customName ? { customName: line.customName } : {}),
  };
  const plan = planEquip(equipment, slot, copy);
  return {
    equipment: plan.equipment,
    // A última unidade tira a linha do rascunho: um "Desfazer" não pode
    // devolver a unidade que agora está no espaço.
    inventory: stowLeaving(
      line.qty <= 1
        ? lines.filter((l) => lineKey(l) !== key)
        : setLineQty(lines, key, line.qty - 1),
      plan.leaving
    ),
    warnings: plan.warnings,
  };
}

/** Guardar a cópia do espaço na mochila, com refino e nome próprio. */
export function planStow(
  equipment: Equipment,
  lines: readonly IInventoryLine[],
  slot: ItemSlot
): IMovePlan | null {
  const read = readSlot(equipment[slot]);
  if (read.kind !== 'copy' || isService(read.copy.snapshot)) return null;
  return {
    equipment: { ...equipment, [slot]: null },
    inventory: addToInventory(lines, {
      itemId: read.copy.itemId,
      snapshot: read.copy.snapshot,
      qty: 1,
      refine: read.copy.refine,
      customName: read.copy.customName,
    }),
    warnings: [],
  };
}

/** Os espaços para onde a cópia de `from` pode ir direto. */
export function moveTargets(equipment: Equipment, from: ItemSlot): ItemSlot[] {
  const read = readSlot(equipment[from]);
  if (read.kind !== 'copy') return [];
  return slotsFor(read.copy.snapshot).filter((slot) => slot !== from);
}

/**
 * Mover a cópia de um espaço para outro. Quem estava no destino troca de lugar
 * com ela quando cabe no espaço que ficou livre; senão volta para o inventário.
 */
export function planMoveSlot(
  equipment: Equipment,
  lines: readonly IInventoryLine[],
  from: ItemSlot,
  to: ItemSlot
): IMovePlan | null {
  const read = readSlot(equipment[from]);
  if (read.kind !== 'copy' || from === to) return null;
  if (!fitsSlot(read.copy.snapshot, to)) return null;
  const plan = planEquip({ ...equipment, [from]: null }, to, read.copy);
  const next = { ...plan.equipment };
  let rest: IEquipPlan['leaving'] = [];
  for (const out of plan.leaving) {
    // Só a peça que estava no destino troca de lugar; o resto vai à mochila.
    if (
      out.from === to &&
      out.copy &&
      next[from] == null &&
      fitsSlot(out.copy.snapshot, from) &&
      readSlot(next[from]).kind === 'empty'
    ) {
      next[from] = out.copy;
    } else {
      rest = [...rest, out];
    }
  }
  return {
    equipment: next,
    inventory: stowLeaving([...lines], rest),
    warnings: plan.warnings,
  };
}

// ─── Mochila antiga → inventário (conversão assistida) ─────────────────────

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** "Potion x3", "Fire Arrow (10)", "2x Antidote", "Mapa ×2" → nome e quantidade. */
export function parseBackpackLine(line: string): { name: string; qty: number } {
  const text = line.trim();
  const patterns: [RegExp, number, number][] = [
    [/^(\d+)\s*[x×]\s+(.+)$/i, 2, 1],
    [/^(.+?)\s+[x×]\s*(\d+)$/i, 1, 2],
    [/^(.+?)\s*\(\s*(\d+)\s*\)$/, 1, 2],
    [/^(.+?)\s*[x×](\d+)$/i, 1, 2],
  ];
  for (const [re, nameAt, qtyAt] of patterns) {
    const m = re.exec(text);
    if (m) {
      const qty = Number(m[qtyAt]);
      if (Number.isInteger(qty) && qty > 0) {
        return { name: m[nameAt].trim(), qty };
      }
    }
  }
  return { name: text, qty: 1 };
}

export interface IBackpackMatch {
  /** A linha como está no texto, para tirá-la de lá. */
  line: string;
  qty: number;
  item: IItemView;
}

/**
 * As linhas da mochila antiga que batem, pelo nome, com um item do catálogo.
 * Nunca converte sozinho: quem decide é a staff. Serviço não entra.
 */
export function matchBackpack(
  text: string | undefined,
  items: readonly IItemView[]
): IBackpackMatch[] {
  const byName = new Map<string, IItemView>();
  for (const item of items) {
    if (item.kind === 'service') continue;
    const key = normalize(item.name);
    if (!byName.has(key)) byName.set(key, item);
  }
  const out: IBackpackMatch[] = [];
  for (const line of (text ?? '').split(/[;\n]/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const { name, qty } = parseBackpackLine(trimmed);
    const item = byName.get(normalize(name));
    if (item) out.push({ line: trimmed, qty, item });
  }
  return out;
}

/** O texto da mochila sem as linhas convertidas. */
export function backpackWithout(
  text: string | undefined,
  lines: readonly string[]
): string {
  const drop = new Set(lines.map((l) => l.trim()));
  // Cada linha que sobra leva o separador que vinha depois dela.
  let out = '';
  for (const part of (text ?? '').match(/[^;\n]*(?:[;\n]|$)/g) ?? []) {
    const body = part.replace(/[;\n]$/, '');
    const trimmed = body.trim();
    if (!trimmed || drop.has(trimmed)) continue;
    const sep = /[;\n]$/.exec(part)?.[0];
    out += trimmed;
    out += sep === '\n' ? '\n' : '; ';
  }
  return out.replace(/(?:;\s|\n)+$/, '');
}

// ─── O que o servidor confere ──────────────────────────────────────────────

/** Recusa por regra; a mensagem vai para a pessoa que editou. */
export class EquipmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EquipmentError';
  }
}

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Os `itemId` que o corpo cita, para o servidor buscar no catálogo. */
export function collectItemIds(incoming: unknown): string[] {
  if (!isRecord(incoming)) return [];
  const ids = new Set<string>();
  for (const slot of SLOT_KEYS) {
    const raw = incoming[slot];
    if (isRecord(raw) && isItemId(raw.itemId)) ids.add(raw.itemId);
  }
  if (Array.isArray(incoming.inventory)) {
    for (const raw of incoming.inventory) {
      if (isRecord(raw) && isItemId(raw.itemId)) ids.add(raw.itemId);
    }
  }
  return [...ids];
}

const cleanRefine = (raw: unknown, snapshot: IItemSnapshot): number => {
  if (raw === undefined || raw === null || raw === 0) return 0;
  if (
    !Number.isInteger(raw) ||
    (raw as number) < 0 ||
    (raw as number) > MAX_REFINE
  ) {
    throw new EquipmentError(`O refino vai de +0 a +${MAX_REFINE}.`);
  }
  if (!isEquippable(snapshot)) {
    throw new EquipmentError(
      `${snapshot.name} não tem refino: só o que se equipa pode ser refinado.`
    );
  }
  return raw as number;
};

const cleanCustomName = (raw: unknown): string | undefined => {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new EquipmentError('O nome próprio precisa ser um texto.');
  }
  const name = raw.trim();
  if (!name) return undefined;
  if (name.length > MAX_CUSTOM_NAME) {
    throw new EquipmentError(
      `O nome próprio tem no máximo ${MAX_CUSTOM_NAME} caracteres.`
    );
  }
  return name;
};

/**
 * O que o servidor grava em `equipment`, a partir do que o cliente mandou.
 *
 * O retrato NUNCA vem do cliente: vem do catálogo, ou da própria ficha quando
 * o item já estava nela (é o que deixa passar um item que saiu do catálogo).
 * Chaves que o corpo não traz ficam como estão na ficha; remover é mandar
 * `null` num espaço ou uma lista sem a linha.
 *
 * @param catalog retratos dos `itemId` citados (ver `collectItemIds`).
 */
export function sanitizeEquipment(
  incoming: Record<string, unknown>,
  stored: Record<string, unknown> | null | undefined,
  catalog: ReadonlyMap<string, IItemSnapshot>,
  options: { allowLegacyText?: boolean } = {}
): Record<string, unknown> {
  const before = stored ?? {};
  const out: Record<string, unknown> = { ...incoming };

  // Retratos que a ficha já tem, de qualquer espaço ou linha.
  const known = new Map<string, IItemSnapshot>();
  for (const slot of SLOT_KEYS) {
    const read = readSlot(before[slot]);
    if (read.kind === 'copy') known.set(read.copy.itemId, read.copy.snapshot);
  }
  for (const line of readInventory(before.inventory)) {
    if (!known.has(line.itemId)) known.set(line.itemId, line.snapshot);
  }

  // Cópias que a ficha já tem (espaços e linhas): mover uma delas não pede o
  // catálogo de novo, e o retrato é o que a ficha guardou.
  const held = new Map<string, IItemSnapshot>();
  const heldKey = (c: {
    itemId: string;
    refine?: unknown;
    customName?: unknown;
  }) =>
    lineKey({
      itemId: c.itemId,
      refine: Number.isInteger(c.refine) ? (c.refine as number) : 0,
      customName:
        typeof c.customName === 'string' && c.customName.trim()
          ? c.customName.trim()
          : undefined,
    });
  for (const slot of SLOT_KEYS) {
    const read = readSlot(before[slot]);
    if (read.kind === 'copy') {
      held.set(heldKey(read.copy), read.copy.snapshot);
    }
  }
  for (const line of readInventory(before.inventory)) {
    if (!held.has(heldKey(line))) held.set(heldKey(line), line.snapshot);
  }

  const lookup = (itemId: string, prefer?: IItemSnapshot): IItemSnapshot => {
    if (!isItemId(itemId)) throw new EquipmentError('Item inválido.');
    const found = prefer ?? catalog.get(itemId) ?? known.get(itemId);
    if (!found) {
      throw new EquipmentError('Esse item não existe no catálogo.');
    }
    return found;
  };

  // ── Espaços ──
  for (const slot of SLOT_KEYS) {
    if (!(slot in incoming)) {
      if (slot in before) out[slot] = before[slot];
      continue;
    }
    const raw = incoming[slot];
    if (raw === null || raw === undefined || raw === '') {
      out[slot] = null;
      continue;
    }
    if (isRecord(raw) && 'itemId' in raw) {
      const storedRead = readSlot(before[slot]);
      const sameItem =
        storedRead.kind === 'copy' && storedRead.copy.itemId === raw.itemId;
      const snapshot = lookup(
        String(raw.itemId),
        sameItem
          ? (storedRead as { copy: ISlotCopy }).copy.snapshot
          : held.get(heldKey(raw as { itemId: string }))
      );
      if (!sameItem && !fitsSlot(snapshot, slot)) {
        throw new EquipmentError(
          `${snapshot.name} não cabe em ${slotLabel(slot)}.`
        );
      }
      const refine = cleanRefine(raw.refine, snapshot);
      const customName = cleanCustomName(raw.customName);
      out[slot] = {
        itemId: String(raw.itemId),
        snapshot,
        refine,
        ...(customName ? { customName } : {}),
      };
      continue;
    }
    // Texto de ficha antiga: só passa se já era exatamente isso na ficha. Ao
    // CRIAR uma ficha (a importação do fórum traz os espaços em texto) vale o
    // texto lido, que `readSlot` já sabe mostrar.
    if (sameJson(raw, before[slot])) {
      out[slot] = before[slot];
      continue;
    }
    if (options.allowLegacyText && readSlot(raw).kind === 'legacy') {
      out[slot] = raw;
      continue;
    }
    throw new EquipmentError(
      `${slotLabel(slot)} não aceita texto livre: escolha um item do catálogo.`
    );
  }

  // Duas mãos: a principal com arma de duas mãos deixa a secundária vazia.
  const hand = readSlot(out.hand);
  if (
    hand.kind === 'copy' &&
    hand.copy.snapshot.twoHanded &&
    readSlot(out.offhand).kind !== 'empty'
  ) {
    throw new EquipmentError(
      `${hand.copy.snapshot.name} usa as duas mãos: a mão secundária fica vazia.`
    );
  }

  // ── Inventário ──
  if (!('inventory' in incoming)) {
    if ('inventory' in before) out.inventory = before.inventory;
    assertNoConjuring(before, out, catalog);
    return out;
  }
  const rawLines = incoming.inventory;
  if (rawLines === null || rawLines === undefined) {
    out.inventory = [];
    assertNoConjuring(before, out, catalog);
    return out;
  }
  if (!Array.isArray(rawLines)) {
    throw new EquipmentError('O inventário precisa ser uma lista.');
  }
  if (rawLines.length > MAX_LINES) {
    throw new EquipmentError('O inventário tem linhas demais.');
  }
  const storedLines = new Map(
    readInventory(before.inventory).map((l) => [lineKey(l), l])
  );
  const merged: IInventoryLine[] = [];
  for (const raw of rawLines) {
    if (!isRecord(raw) || !isItemId(raw.itemId)) {
      throw new EquipmentError('Item do inventário inválido.');
    }
    const qty = raw.qty;
    if (
      !Number.isInteger(qty) ||
      (qty as number) < 0 ||
      (qty as number) > MAX_QTY
    ) {
      throw new EquipmentError(
        'A quantidade precisa ser um número inteiro, de 1 para cima.'
      );
    }
    // Quantidade 0 é a linha que sai ao salvar.
    if (qty === 0) continue;

    const refineRaw = raw.refine;
    const customName = cleanCustomName(raw.customName);
    const probe = {
      itemId: raw.itemId,
      refine: Number.isInteger(refineRaw) ? (refineRaw as number) : 0,
      customName,
    };
    const sameLine = storedLines.get(lineKey(probe));
    const snapshot = lookup(
      raw.itemId,
      sameLine?.snapshot ?? held.get(lineKey(probe))
    );
    if (isService(snapshot)) {
      throw new EquipmentError(
        `${snapshot.name} é um serviço e não entra no inventário.`
      );
    }
    const refine = cleanRefine(refineRaw, snapshot);
    const line: IInventoryLine = {
      itemId: raw.itemId,
      snapshot,
      qty: qty as number,
      ...(refine > 0 ? { refine } : {}),
      ...(customName ? { customName } : {}),
    };
    const key = lineKey(line);
    const at = merged.findIndex((l) => lineKey(l) === key);
    if (at === -1) merged.push(line);
    else merged[at] = { ...merged[at], qty: merged[at].qty + line.qty };
  }
  out.inventory = merged;
  assertNoConjuring(before, out, catalog);
  return out;
}

/** Unidades de cada item na ficha: uma por espaço com cópia, mais as linhas. */
function unitsByItem(equipment: Record<string, unknown>): Map<string, number> {
  const units = new Map<string, number>();
  const add = (id: string, n: number) =>
    units.set(id, (units.get(id) ?? 0) + n);
  for (const slot of SLOT_KEYS) {
    const read = readSlot(equipment[slot]);
    if (read.kind === 'copy') add(read.copy.itemId, 1);
  }
  for (const line of readInventory(equipment.inventory)) {
    add(line.itemId, line.qty);
  }
  return units;
}

/**
 * Mover entre espaço e inventário não cria nem some unidade: um item que não
 * está no catálogo só pode ficar igual ou diminuir. Do catálogo, sobe à vontade.
 */
function assertNoConjuring(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  catalog: ReadonlyMap<string, IItemSnapshot>
) {
  const was = unitsByItem(before);
  for (const [itemId, now] of unitsByItem(after)) {
    if (catalog.has(itemId)) continue;
    if (now > (was.get(itemId) ?? 0)) {
      throw new EquipmentError(
        'Esse item não está mais no catálogo: não dá para aumentar as unidades.'
      );
    }
  }
}
