import type { IItemWeapon } from '../db/items/item.d';
import { ItemInputError } from '../lib/itemCatalog';
import {
  columnDefsOf,
  type CellValue,
  type IColumnDef,
} from '../lib/itemColumns';
import { parseGrip } from './itemTopic.service';

type Raw = Record<string, unknown>;

/** Propriedades da linha primeiro, depois as da categoria que faltam. */
export function mergeProperties(
  own: string[] | undefined,
  inherited: string[] | undefined
): string[] {
  const out = [...(own ?? [])];
  const seen = new Set(out.map((p) => p.toLowerCase()));
  for (const p of inherited ?? []) {
    if (!seen.has(p.toLowerCase())) out.push(p);
  }
  return out;
}

const isEmpty = (v: unknown) => v === undefined || v === null || v === '';
const sameCell = (a: unknown, b: unknown) =>
  (isEmpty(a) && isEmpty(b)) || String(a) === String(b);

/**
 * Alcance, propriedades e quantidade por compra vivem em dois lugares: o
 * campo tipado (lido por combate e fichas) e o espelho em `extra[id]` (tabela
 * e detalhe). A edição mantém os dois juntos, no servidor:
 * - a célula em `extra` mudou → ela manda, e o campo tipado é derivado dela
 *   (vazia limpa o campo; valor inválido é recusado);
 * - só o campo tipado mudou → o `extra` é refeito a partir dele.
 * `clean` é alterado no lugar; `current` é o item gravado (`null` na criação).
 */
export function mirrorTypedColumns(
  category: { columnDefs?: unknown; columns?: unknown; properties?: string[] },
  clean: Raw,
  current: Raw | null
): void {
  const defs = columnDefsOf(category).filter(
    (d) =>
      d.role === 'range' || d.role === 'properties' || d.role === 'packSize'
  );
  if (!defs.length) return;
  const nextExtra = { ...((clean.extra ?? current?.extra ?? {}) as Raw) };
  const oldExtra = (current?.extra ?? {}) as Raw;
  let extraTouched = false;

  for (const def of defs) {
    const cell = nextExtra[def.id];
    const extraChanged =
      'extra' in clean &&
      !sameCell(cell, oldExtra[def.id]) &&
      // Na criação só vale a célula preenchida: vazia é "não informado".
      (current !== null || !isEmpty(cell));
    if (extraChanged) {
      deriveTyped(def, cell, category, clean, current);
    } else if (typedChanged(def, clean, current)) {
      const value = typedAsCell(def, clean, current);
      if (isEmpty(value)) delete nextExtra[def.id];
      else nextExtra[def.id] = value as CellValue;
      extraTouched = true;
    }
  }
  if (extraTouched) clean.extra = nextExtra;
}

function typedChanged(def: IColumnDef, clean: Raw, current: Raw | null) {
  if (def.role === 'packSize') {
    return (
      'packSize' in clean && clean.packSize !== (current?.packSize ?? null)
    );
  }
  if (def.role === 'properties') {
    return (
      'properties' in clean &&
      (clean.properties as string[]).join('\n') !==
        ((current?.properties as string[]) ?? []).join('\n')
    );
  }
  return false; // range has no typed field of its own in the editor
}

function typedAsCell(def: IColumnDef, clean: Raw, current: Raw | null) {
  if (def.role === 'packSize') return clean.packSize ?? null;
  if (def.role === 'properties') {
    return ((clean.properties ?? current?.properties ?? []) as string[]).join(
      ', '
    );
  }
  return null;
}

function deriveTyped(
  def: IColumnDef,
  cell: unknown,
  category: { properties?: string[] },
  clean: Raw,
  current: Raw | null
) {
  if (def.role === 'packSize') {
    if (isEmpty(cell)) {
      clean.packSize = null;
      return;
    }
    const n = Number(cell);
    if (!Number.isInteger(n) || n < 1) {
      throw new ItemInputError(
        `"${def.label}": informe um número inteiro a partir de 1.`
      );
    }
    clean.packSize = n;
  } else if (def.role === 'properties') {
    const own = isEmpty(cell) ? [] : parseGrip(String(cell)).properties;
    clean.properties = mergeProperties(own, category.properties);
  } else if (def.role === 'range') {
    // Only weapons carry a range; elsewhere the cell stays in `extra` alone.
    const weapon = (clean.weapon ?? current?.weapon) as IItemWeapon | null;
    if (weapon && weapon.damage) {
      clean.weapon = { ...weapon, range: isEmpty(cell) ? null : String(cell) };
    }
  }
}
