import { createHash } from 'node:crypto';
import type { IImportReport } from './itemImport.service';

/** JSON com chaves ordenadas: mesma entrada, mesmo texto. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries
      .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Resume o plano: status, chave e campos de cada registro (categorias, efeitos
 * e itens) e as colunas inferidas. Ignora contagens "antes/depois" do banco,
 * que já decorrem do que está resumido.
 */
export function fingerprintOf(report: IImportReport): string {
  const details = (entity: IImportReport['items']) =>
    entity.details.map((d) => ({
      status: d.status,
      key: d.key,
      changes: d.changes.map((c) => ({
        field: c.field,
        before: c.before,
        after: c.after,
        protected: c.protected,
      })),
    }));
  const plan = {
    categories: details(report.categories),
    effects: details(report.effects),
    items: details(report.items),
    columns: report.columns,
    // Lojas bloqueadas mudam o que o plano deixa de fazer; avisos não entram.
    blocked: report.blockedShops.map((b) => b.id).sort(),
  };
  return createHash('sha1').update(stableStringify(plan)).digest('hex');
}
