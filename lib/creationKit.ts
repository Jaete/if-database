/**
 * Level 1 of a class 2.0 (`edition === 2`) at creation, as pure rules: the
 * starting equipment, the picks and what is still missing. No database;
 * `services/kitCreation.service.ts` loads and `creation.service.ts` writes.
 */

import type {
  IClassKit,
  IKitCreation,
  IKitStartingGrant,
} from '../db/classes/classKit.d';
import type { ICreationKit } from '../db/players/player.d';
import type { ItemSlot } from '../db/items/item.d';
import {
  dueChoices,
  isTechnique,
  openSlots,
  optionSetOf,
  pickTechnique,
  type IClassSheet,
  type ISheetRace,
} from './classRules';
import type { IIssue } from './creation';
import {
  KitRuleError,
  applyPicks,
  parseKitChoices,
  type IVisibleIds,
} from './levelUpKit';
import {
  addToInventory,
  fitsSlot,
  lineKey,
  readInventory,
  readSlot,
  setLineQty,
  type IItemSnapshot,
} from './sheetItems';
import { ATTRIBUTE_LABELS } from './levelUp';
import { isOneHandedMelee } from './weaponRange';

export interface IKitItem {
  itemId: string;
  name: string;
  kind: string;
  /** Catalog category slug ("armaduras-leves"). */
  category: string;
  categoryName: string;
  tier: string | null;
  twoHanded: boolean;
  icon: string | null;
  /** The catalog's "Categoria" column of a weapon (Simples, Marcial...). */
  training: string | null;
  /** Catalog properties ("Pesada"). */
  properties?: string[];
}

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** "Escudo de Torre Reforçado" is an "Escudo Torre": every word is there. */
const namedAfter = (itemName: string, excluded: string) => {
  const words = fold(itemName).split(/\s+/);
  return fold(excluded)
    .split(/\s+/)
    .every((w) => words.includes(w));
};

/** What the grant would offer if the class did not rule it out, and why. */
export const excludedOptions = (
  grant: IKitStartingGrant,
  items: readonly IKitItem[],
  className: string
): (IKitItem & { reason: string })[] =>
  grantOptions({ ...grant, except: [], withoutProperties: [] }, items).flatMap(
    (item) => {
      const rule = (grant.except ?? []).find((n) => namedAfter(item.name, n));
      if (rule) return [{ ...item, reason: `${className} não usa ${rule}.` }];
      const property = barredBy(grant, item);
      return property
        ? [
            {
              ...item,
              reason: `Armas com a propriedade ${property} ficam fora desta escolha.`,
            },
          ]
        : [];
    }
  );

const barredBy = (grant: IKitStartingGrant, item: IKitItem) =>
  grant.withoutProperties?.find((name) =>
    item.properties?.some((p) => fold(p) === fold(name))
  );

/** The stored pick of an optional grant the player declined. */
export const DECLINED_GRANT = 'none';

export const grantOptions = (
  grant: IKitStartingGrant,
  items: readonly IKitItem[]
): IKitItem[] =>
  items.filter(
    (item) =>
      item.tier === grant.tier &&
      grant.from.some(
        (f) =>
          f.kind === item.kind &&
          (!f.categories || f.categories.includes(item.category)) &&
          (!f.training ||
            f.training.some((t) => fold(t) === fold(item.training ?? ''))) &&
          (!f.oneHandedMelee ||
            isOneHandedMelee({ ...item, categoryKey: item.category }))
      ) &&
      !(grant.except ?? []).some((name) => namedAfter(item.name, name)) &&
      !barredBy(grant, item)
  );

const offersExtra = (
  creation: IKitCreation | undefined,
  id: string,
  value: unknown
) =>
  !!creation?.equipment.extraChoices?.some(
    (c) => c.id === id && c.options.some((o) => o === value)
  );

const takenByName = (grant: IKitStartingGrant, value: unknown) =>
  !!grant.byName?.some((name) => name === value);

/** What the class writes on the sheet: the fixed extras and the chosen ones. */
export const startingExtras = (
  creation: IKitCreation | undefined,
  picks: ICreationKit | undefined
): string[] => [
  ...(creation?.equipment.extras ?? []),
  ...(creation?.equipment.grants ?? []).flatMap((g) => {
    const value = picks?.equipment?.[g.id];
    return value && takenByName(g, value) ? [value] : [];
  }),
  ...(creation?.equipment.extraChoices ?? []).flatMap((c) => {
    const value = picks?.extraChoices?.[c.id];
    return value && offersExtra(creation, c.id, value) ? [value] : [];
  }),
];

// ── Picks ────────────────────────────────────────────────

/** A level 1 sheet with the stored picks, as the rules engine reads it. */
export const creationSheetOf = (
  race: ISheetRace,
  picks: ICreationKit | undefined
): IClassSheet => ({
  level: 1,
  race,
  techniques: (picks?.techniques ?? []).map((t) => ({
    slotLevel: 1,
    powerId: t.powerId,
    ...(t.option ? { option: t.option } : {}),
    acquiredAtLevel: 1,
  })),
  choices: picks?.choices ?? [],
});

/** Drops what the parent chosen (the Order) does not offer. */
function offeredChoices<T extends { setId: string; optionId: string }>(
  kit: IClassKit,
  choices: T[]
): T[] {
  return choices.filter((c) => {
    const set = kit.choiceSets.find((s) => s.id === c.setId);
    if (!set?.within) return true;
    const parent = choices.find((p) => p.setId === set.within)?.optionId;
    const of = set.options.find((o) => o.id === c.optionId)?.of;
    return !!parent && !!of?.includes(parent);
  });
}

/**
 * The stored picks without what the class no longer offers: a removed or
 * reserved technique, and a removed set or option. They count as not chosen.
 */
export function usableKitPicks(
  kit: IClassKit,
  picks: ICreationKit
): ICreationKit {
  const offered = (set: IClassKit['choiceSets'][number], value?: string) =>
    set.freeText ? !!value?.trim() : set.options.some((o) => o.id === value);
  return {
    ...picks,
    ...(picks.techniques
      ? {
          techniques: picks.techniques.filter((t) => {
            const power = kit.powers.find((p) => p.id === t.powerId);
            if (!power || !isTechnique(power)) return false;
            if (power.status === 'reserved') return false;
            const set = optionSetOf(kit, power);
            return set ? offered(set, t.option) : !t.option;
          }),
        }
      : {}),
    ...(picks.choices
      ? {
          choices: offeredChoices(kit, picks.choices).filter((c) => {
            const set = kit.choiceSets.find((s) => s.id === c.setId);
            return !!set && offered(set, c.optionId);
          }),
        }
      : {}),
    ...(picks.extraChoices
      ? {
          extraChoices: Object.fromEntries(
            Object.entries(picks.extraChoices).filter(([id, value]) =>
              offersExtra(kit.creation, id, value)
            )
          ),
        }
      : {}),
  };
}

export interface IKitDraftContext {
  /** With the weapon families of the catalog already in. */
  kit: IClassKit;
  race: ISheetRace;
  visible: IVisibleIds;
  items: readonly IKitItem[];
  isStaff: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The client's `creation.kit` over the stored one. Only the keys sent are
 * replaced, and each is checked against the class. Throws `KitRuleError`.
 */
export function mergeKitDraft(
  ctx: IKitDraftContext,
  stored: ICreationKit,
  incoming: unknown
): ICreationKit {
  const creation = ctx.kit.creation;
  if (!creation) throw new KitRuleError('A classe não tem ficha-base.');
  if (!isRecord(incoming)) throw new KitRuleError('Escolhas inválidas.');
  // Keeping what the class dropped would refuse every later save.
  const next: ICreationKit = usableKitPicks(ctx.kit, stored);

  if ('saveChoice' in incoming) {
    const value = incoming.saveChoice;
    if (value === '' || value === null) delete next.saveChoice;
    else {
      const key = creation.savingThrows.choose.find((k) => k === value);
      if (!key) throw new KitRuleError('Salvaguarda inválida para a classe.');
      next.saveChoice = key;
    }
  }

  if ('techniques' in incoming || 'choices' in incoming) {
    const parsed = parseKitChoices({
      // `parseKitChoices` requires a slot level; it is overwritten below.
      techniques:
        'techniques' in incoming
          ? Array.isArray(incoming.techniques)
            ? incoming.techniques.map((t) =>
                isRecord(t) ? { ...t, slotLevel: 1 } : t
              )
            : incoming.techniques
          : (next.techniques ?? []).map((t) => ({ ...t, slotLevel: 1 })),
      choices: 'choices' in incoming ? incoming.choices : (next.choices ?? []),
      hp: { mode: 'fixed' },
    });
    // The slot is the server's: level 1, whatever the client says.
    const techniques = parsed.techniques ?? [];
    const slots = openSlots(ctx.kit, creationSheetOf(ctx.race, undefined));
    if (techniques.length > slots.length) {
      throw new KitRuleError(`Escolha só ${slots.length} técnicas.`);
    }
    const sheet = applyPicks(
      ctx.kit,
      creationSheetOf(ctx.race, undefined),
      { techniques, choices: offeredChoices(ctx.kit, parsed.choices ?? []) },
      ctx.visible,
      ctx.isStaff
    );
    next.techniques = sheet.techniques.map((t) => ({
      powerId: t.powerId,
      ...(t.option ? { option: t.option } : {}),
    }));
    next.choices = sheet.choices;
  }

  if ('equipment' in incoming) {
    const raw = incoming.equipment;
    if (!isRecord(raw)) throw new KitRuleError('Equipamento inválido.');
    const equipment = { ...(next.equipment ?? {}) };
    for (const [id, value] of Object.entries(raw)) {
      const grant = creation.equipment.grants.find((g) => g.id === id);
      if (!grant) throw new KitRuleError('Item fora do equipamento inicial.');
      if (value === '' || value === null) {
        delete equipment[grant.id];
        continue;
      }
      if (value === DECLINED_GRANT && grant.optional) {
        equipment[grant.id] = DECLINED_GRANT;
        continue;
      }
      if (
        !takenByName(grant, value) &&
        !grantOptions(grant, ctx.items).some((i) => i.itemId === value)
      ) {
        throw new KitRuleError(`${grant.label}: item não disponível.`);
      }
      equipment[grant.id] = String(value);
    }
    next.equipment = equipment;
  }

  if ('extraChoices' in incoming) {
    const raw = incoming.extraChoices;
    if (!isRecord(raw)) throw new KitRuleError('Equipamento inválido.');
    const chosen = { ...(next.extraChoices ?? {}) };
    for (const [id, value] of Object.entries(raw)) {
      const choice = creation.equipment.extraChoices?.find((c) => c.id === id);
      if (!choice) throw new KitRuleError('Item fora do equipamento inicial.');
      if (value === '' || value === null) {
        delete chosen[choice.id];
        continue;
      }
      if (!offersExtra(creation, choice.id, value)) {
        throw new KitRuleError(`${choice.label}: item não disponível.`);
      }
      chosen[choice.id] = String(value);
    }
    next.extraChoices = chosen;
  }
  return next;
}

/** Drops the techniques the sheet no longer qualifies for (race change). */
export function eligibleTechniques(
  kit: IClassKit,
  race: ISheetRace,
  picks: ICreationKit
): NonNullable<ICreationKit['techniques']> {
  let sheet = creationSheetOf(race, { choices: picks.choices });
  return (picks.techniques ?? []).filter((t) => {
    const result = pickTechnique(kit, sheet, { slotLevel: 1, ...t });
    if (result.ok) sheet = result.sheet;
    return result.ok;
  });
}

/** What the level 1 of the class still needs. */
export function kitCreationIssues(
  kit: IClassKit,
  race: ISheetRace,
  picks: ICreationKit | undefined,
  items: readonly IKitItem[]
): IIssue[] {
  const out: IIssue[] = [];
  const need = (step: IIssue['step'], message: string) =>
    out.push({ step, kind: 'required', message });
  const creation = kit.creation;
  if (!creation) {
    need('classe', 'A classe ainda não tem ficha-base.');
    return out;
  }
  const { savingThrows, equipment } = creation;
  if (
    savingThrows.choose.length &&
    !savingThrows.choose.some((k) => k === picks?.saveChoice)
  ) {
    const names = savingThrows.choose.map((k) => ATTRIBUTE_LABELS[k][1]);
    need('nivel1', `Falta escolher a salvaguarda: ${names.join(' ou ')}.`);
  }

  const sheet = creationSheetOf(race, picks && usableKitPicks(kit, picks));
  const needTechnique = (message: string) =>
    out.push({
      step: 'nivel1',
      part: 'tecnicas',
      kind: 'required',
      message,
    });
  const open = openSlots(kit, sheet).length;
  if (open) {
    const total = sheet.techniques.length + open;
    needTechnique(`Falta escolher técnica (${total - open} de ${total}).`);
  }
  for (const { set, missing } of dueChoices(kit, sheet)) {
    if (missing) need('nivel1', `Falta escolher: ${set.name}.`);
  }
  for (const grant of equipment.grants) {
    const chosen = picks?.equipment?.[grant.id];
    if (grant.optional && chosen === DECLINED_GRANT) continue;
    if (takenByName(grant, chosen)) continue;
    const options = grantOptions(grant, items);
    if (chosen && options.some((i) => i.itemId === chosen)) continue;
    // Already on the sheet: a catalog change does not take it back.
    if (
      chosen &&
      picks?.granted?.items.some(
        (g) => g.grant === grant.id && g.itemId === chosen
      )
    ) {
      continue;
    }
    out.push({
      step: 'equipamento',
      kind: options.length || grant.byName?.length ? 'required' : 'recommended',
      message:
        options.length || grant.byName?.length
          ? `Falta escolher: ${grant.label} (Rank ${grant.tier}).`
          : `${grant.label}: o catálogo não tem item disponível, a staff acerta.`,
    });
  }
  for (const choice of equipment.extraChoices ?? []) {
    if (offersExtra(creation, choice.id, picks?.extraChoices?.[choice.id])) {
      continue;
    }
    need('equipamento', `Falta escolher: ${choice.label}.`);
  }
  return out;
}

// ── Starting equipment on the sheet ──────────────────────

type TGranted = NonNullable<ICreationKit['granted']>;
type Doc = Record<string, unknown>;

export interface IStartingDesired {
  grant: IKitStartingGrant;
  itemId: string;
}

const keyOf = (list: { grant: string; itemId: string }[]) =>
  list
    .map((g) => `${g.grant}:${g.itemId}`)
    .sort()
    .join();

export const startingKitChanged = (
  granted: TGranted | undefined,
  desired: readonly IStartingDesired[]
) =>
  keyOf(granted?.items ?? []) !==
  keyOf(desired.map((d) => ({ grant: d.grant.id, itemId: d.itemId })));

const isPristine = (copy: { refine?: number; customName?: string }) =>
  !copy.refine && !copy.customName;

/**
 * Takes back what the class had put on the sheet and puts what is chosen now,
 * touching only the grants whose item changed. A slot holding something else is
 * left alone (the new item goes to the inventory), and a copy the staff refined,
 * renamed or moved is not removed. The one exception: an untouched off hand
 * grant steps aside for a new two-handed main weapon, and comes back after it.
 */
export function applyStartingKit(
  equipment: Doc,
  granted: TGranted | undefined,
  desired: readonly IStartingDesired[],
  snapshots: ReadonlyMap<string, IItemSnapshot>
): { equipment: Doc; items: TGranted['items'] } {
  const next: Doc = { ...equipment };
  let inventory = readInventory(next.inventory);
  const takeFromInventory = (itemId: string) => {
    const key = lineKey({ itemId });
    const line = inventory.find((l) => lineKey(l) === key);
    if (!line) return null;
    inventory =
      line.qty <= 1
        ? inventory.filter((l) => lineKey(l) !== key)
        : setLineQty(inventory, key, line.qty - 1);
    return line;
  };

  const kept = new Map<string, TGranted['items'][number]>();
  let freedTwoHands = false;
  for (const record of granted?.items ?? []) {
    const { grant, itemId, at } = record;
    if (desired.some((d) => d.grant.id === grant && d.itemId === itemId)) {
      kept.set(grant, record);
    } else if (at === 'inventory') {
      takeFromInventory(itemId);
    } else {
      const read = readSlot(next[at]);
      if (
        read.kind === 'copy' &&
        read.copy.itemId === itemId &&
        isPristine(read.copy)
      ) {
        if (read.copy.snapshot.twoHanded) freedTwoHands = true;
        delete next[at];
      }
    }
  }

  const items: TGranted['items'] = [];
  for (const { grant, itemId } of desired) {
    const record = kept.get(grant.id);
    if (record) {
      items.push(record);
      continue;
    }
    const snapshot = snapshots.get(itemId);
    if (!snapshot) continue;
    const slot: ItemSlot = grant.slot;
    const off = readSlot(next.offhand);
    if (
      slot === 'hand' &&
      snapshot.twoHanded &&
      readSlot(next.hand).kind === 'empty' &&
      off.kind === 'copy' &&
      isPristine(off.copy)
    ) {
      for (const [id, other] of kept) {
        if (other.at !== 'offhand' || other.itemId !== off.copy.itemId)
          continue;
        inventory = addToInventory(inventory, {
          itemId: off.copy.itemId,
          snapshot: off.copy.snapshot,
        });
        delete next.offhand;
        kept.set(id, { ...other, at: 'inventory' });
      }
    }
    const main = readSlot(next.hand);
    const twoHanded =
      slot === 'offhand' &&
      (snapshot.twoHanded ||
        (main.kind === 'copy' && main.copy.snapshot.twoHanded));
    const free =
      readSlot(next[slot]).kind === 'empty' &&
      !twoHanded &&
      fitsSlot(snapshot, slot) &&
      !(snapshot.twoHanded && readSlot(next.offhand).kind !== 'empty');
    if (free) next[slot] = { itemId, snapshot, refine: 0 };
    else inventory = addToInventory(inventory, { itemId, snapshot });
    items.push({
      grant: grant.id,
      itemId,
      at: free ? slot : 'inventory',
    });
  }

  const main = readSlot(next.hand);
  if (
    freedTwoHands &&
    !(main.kind === 'copy' && main.copy.snapshot.twoHanded) &&
    readSlot(next.offhand).kind === 'empty'
  ) {
    const at = items.findIndex(
      (i) =>
        i.at === 'inventory' &&
        desired.some(
          (d) => d.grant.id === i.grant && d.grant.slot === 'offhand'
        )
    );
    const line = inventory.find(
      (l) => lineKey(l) === lineKey({ itemId: items[at]?.itemId ?? '' })
    );
    if (line && fitsSlot(line.snapshot, 'offhand')) {
      takeFromInventory(line.itemId);
      next.offhand = {
        itemId: line.itemId,
        snapshot: line.snapshot,
        refine: 0,
      };
      items[at] = { ...items[at], at: 'offhand' };
    }
  }
  next.inventory = inventory;
  return { equipment: next, items };
}

/**
 * The backpack text with the granted extras, or without the ones taken back.
 * `extras` is what the class is answerable for: an entry the player had already
 * written is not recorded, so it is never taken back.
 */
export function backpackWith(
  text: string,
  before: readonly string[],
  after: readonly string[]
): { text: string; extras: string[] } {
  const dropped = before.filter((x) => !after.includes(x));
  const lines = text.split('\n').filter((l) => !dropped.includes(l.trim()));
  const missing = after.filter((x) => !lines.some((l) => l.includes(x)));
  return {
    text: [...missing, ...lines].join('\n').replace(/\n+$/, ''),
    extras: after.filter((x) => before.includes(x) || missing.includes(x)),
  };
}
