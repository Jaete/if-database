import {
  columnDefsOf,
  generateColumnId,
  norm,
  type CellValue,
  type IColumnDef,
} from './itemColumns';

const isExtra = (def: Pick<IColumnDef, 'role'>) => def.role === null;

interface ICategoryLike {
  columns?: unknown;
  columnDefs?: unknown;
}

interface IItemLike {
  slug: string;
  extra?: Record<string, unknown> | null;
}

export interface IMovePlan {
  /** Colunas que o destino ainda não tem e serão criadas (só as com valor). */
  newColumns: IColumnDef[];
  /** Colunas finais do destino (as atuais mais as novas). */
  defs: IColumnDef[];
  /** `extra` já reescrito com os ids do destino, por slug. */
  extras: Map<string, Record<string, CellValue>>;
}

/**
 * Mover itens entre categorias: cada célula de `extra` segue para a coluna do
 * destino com o mesmo rótulo; sem par, a coluna é criada no destino.
 */
export function planMove(
  sources: ReadonlyMap<string, ICategoryLike>,
  items: readonly (IItemLike & { categoryId: string })[],
  target: ICategoryLike
): IMovePlan {
  const targetDefs = columnDefsOf(target);
  const defs = [...targetDefs];
  const byLabel = new Map(
    targetDefs.filter(isExtra).map((d) => [norm(d.label), d])
  );
  const created = new Map<string, IColumnDef>();
  const extras = new Map<string, Record<string, CellValue>>();

  for (const item of items) {
    const source = sources.get(item.categoryId);
    const out: Record<string, CellValue> = {};
    const raw = item.extra ?? {};
    if (source) {
      for (const def of columnDefsOf(source).filter(isExtra)) {
        if (!Object.hasOwn(raw, def.id)) continue;
        const value = raw[def.id] as CellValue;
        if (value === '' || value === null || value === undefined) continue;
        const key = norm(def.label);
        let dest = byLabel.get(key);
        if (!dest) {
          const id = generateColumnId(
            def.label,
            defs.map((d) => d.id)
          );
          dest = {
            ...def,
            id,
            role: null,
            required: false,
            forumHeader: undefined,
          };
          if (dest.forumHeader === undefined) delete dest.forumHeader;
          defs.push(dest);
          byLabel.set(key, dest);
          created.set(id, dest);
        }
        out[dest.id] = value;
      }
    }
    extras.set(item.slug, out);
  }
  return { newColumns: [...created.values()], defs, extras };
}
