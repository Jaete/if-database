import type { Document, HydratedDocument, Model } from 'mongoose';

/**
 * Campos que a reimportação do fórum nunca pode ser dona: controle de origem e
 * de curadoria. O resto, se a staff editar num registro vindo do fórum, passa a
 * constar em `curatedFields` e fica protegido. `offShop` é curável: a staff
 * pode tirar ou devolver um item da loja e a reimportação respeita.
 */
const NOT_CURATABLE = new Set([
  'source',
  'curatedFields',
  '_id',
  'createdAt',
  'updatedAt',
]);

interface ICuratable extends Document {
  source: { source: 'forum' | 'app' };
  curatedFields: string[];
}

/**
 * Campos de topo que `changes` toca, prontos para `curatedFields`. Caminhos
 * pontilhados (`weapon.damage`) viram o primeiro segmento, que é a unidade que
 * a reimportação compara; operadores (`$set`) são ignorados.
 */
export function curatedFields(
  changes: Record<string, unknown>,
  explicit?: readonly string[]
): string[] {
  const fields = new Set<string>();
  for (const key of Object.keys(changes)) {
    if (key.startsWith('$')) continue;
    const top = key.split('.')[0];
    if (top && !NOT_CURATABLE.has(top)) fields.add(top);
  }
  if (explicit) {
    // `extra` is curated cell by cell (`extra.<id>`): the explicit entries
    // replace the whole-field `extra` that `changes` would otherwise give.
    fields.delete('extra');
    for (const field of explicit) fields.add(field);
  }
  return [...fields];
}

/** `curatedFields` depois de aplicar `changes` a um registro. */
export function withCuration(
  doc: Pick<ICuratable, 'source' | 'curatedFields'>,
  changes: Record<string, unknown>,
  explicit?: readonly string[]
): string[] {
  const current = new Set(doc.curatedFields ?? []);
  if (doc.source?.source === 'forum') {
    for (const field of curatedFields(changes, explicit)) current.add(field);
  }
  return [...current];
}

/** Remove de `data` o que o chamador nunca pode gravar à mão. */
export function stripProtected<T extends Record<string, unknown>>(
  data: T
): Partial<T> {
  const copy: Partial<T> = { ...data };
  for (const key of Object.keys(copy)) {
    if (key.startsWith('$')) delete copy[key as keyof T];
  }
  for (const field of [
    '_id',
    'source',
    'curatedFields',
    'createdAt',
    'updatedAt',
  ] as const) {
    delete copy[field as keyof T];
  }
  return copy;
}

/**
 * Grava `changes` e, num registro do fórum, acrescenta os campos tocados a
 * `curatedFields` no mesmo update (`$addToSet`), sem ler antes: edições
 * concorrentes não perdem curadoria. `null` se o registro não existe.
 */
export async function updateCurated<T extends ICuratable>(
  model: Model<T>,
  filter: Record<string, unknown>,
  changes: Record<string, unknown>,
  explicit?: string[]
): Promise<HydratedDocument<T> | null> {
  const options = { returnDocument: 'after', runValidators: true } as const;
  const fields = curatedFields(changes, explicit);
  if (fields.length) {
    const forum = await model.findOneAndUpdate(
      { ...filter, 'source.source': 'forum' },
      { $set: changes, $addToSet: { curatedFields: { $each: fields } } },
      options
    );
    if (forum) return forum;
  }
  return model.findOneAndUpdate(filter, { $set: changes }, options);
}

/**
 * "Devolve ao fórum": tira `field` de `curatedFields`, e a próxima importação
 * volta a atualizá-lo. Caminho pontilhado vale o primeiro segmento
 * (`weapon.range` → `weapon`), menos `extra.<id>`, que é uma entrada própria
 * (a célula do item).
 */
export async function releaseToForum<T extends ICuratable>(
  model: Model<T>,
  filter: Record<string, unknown>,
  field: string
): Promise<HydratedDocument<T> | null> {
  return model.findOneAndUpdate(
    filter,
    {
      $pull: {
        curatedFields: field.startsWith('extra.') ? field : field.split('.')[0],
      },
    },
    { returnDocument: 'after' }
  );
}
