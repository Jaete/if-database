import {
  COLUMN_ID_PATTERN,
  MAX_COLUMNS,
  MAX_LABEL,
  MAX_OPTION,
  MAX_OPTIONS,
  TIER_LETTERS,
  flagsFor,
  generateColumnId,
  canRemoveColumn,
  type ColumnRole,
  type ColumnType,
  type IColumnDef,
} from './itemColumns';
import {
  COLUMN_ROLE_LABELS,
  flagBlockedReason,
  roleDefaultType,
  type ColumnFlag,
} from './itemColumnLabels';

/**
 * Operações do construtor de colunas sobre a lista em edição. Puro: devolve
 * listas novas, não lê nem grava nada. Colunas que ainda não existem no banco
 * ganham um id provisório (`novaColuna…`); `finalizeIds` troca esse id por um
 * derivado do rótulo na hora de salvar, quando o rótulo já é o definitivo.
 */

const TEMP_PREFIX = 'novaColuna';

/** Desliga as opções que o tipo não comporta e tira o que não é dele. */
function fitToType(def: IColumnDef): IColumnDef {
  const next: IColumnDef = { ...def };
  if (next.type !== 'select') delete next.options;
  if (next.type !== 'number') delete next.unit;
  if (next.type !== 'text') delete next.asLink;
  (['sortable', 'filterable', 'searchable'] as const).forEach((flag) => {
    if (flagBlockedReason(next, flag)) next[flag] = false;
  });
  return next;
}

/** Coluna personalizada nova, sem rótulo, no fim da lista. */
export function addColumn(defs: readonly IColumnDef[]): IColumnDef[] {
  let n = 1;
  const ids = new Set(defs.map((d) => d.id));
  while (ids.has(`${TEMP_PREFIX}${n}`)) n += 1;
  return [
    ...defs,
    {
      id: `${TEMP_PREFIX}${n}`,
      label: '',
      role: null,
      type: 'text',
      required: false,
      ...flagsFor('text'),
    },
  ];
}

/** Coluna ligada a um campo do sistema (o tipo vem do papel). */
export function addRoleColumn(
  defs: readonly IColumnDef[],
  role: ColumnRole
): IColumnDef[] {
  if (defs.some((d) => d.role === role)) return [...defs];
  const base = addColumn(defs)[defs.length];
  const type = roleDefaultType(role);
  const def = fitToType({
    ...base,
    label: COLUMN_ROLE_LABELS[role],
    role,
    type,
    required: role === 'name',
    ...flagsFor(type),
    ...(type === 'select' ? { options: [...TIER_LETTERS] as string[] } : {}),
  });
  return [...defs, def];
}

/** Novo tipo; `values` (valores já gravados) viram as opções de uma lista. */
export function setColumnType(
  def: IColumnDef,
  type: ColumnType,
  values: readonly string[] = []
): IColumnDef {
  if (def.type === type) return def;
  const next: IColumnDef = { ...def, type };
  if (type === 'select') {
    const options = [...new Set(values.map((v) => v.trim()).filter(Boolean))]
      .filter((v) => v.length <= MAX_OPTION)
      .slice(0, MAX_OPTIONS);
    next.options = options;
  }
  return fitToType(next);
}

export function setColumnFlag(
  def: IColumnDef,
  flag: ColumnFlag,
  value: boolean
): IColumnDef {
  if (flagBlockedReason(def, flag)) return def;
  return { ...def, [flag]: value };
}

/** Move a coluna `from` para a posição `to` (as outras se ajeitam). */
export function moveColumn(
  defs: readonly IColumnDef[],
  from: number,
  to: number
): IColumnDef[] {
  if (from === to || from < 0 || to < 0) return [...defs];
  if (from >= defs.length || to >= defs.length) return [...defs];
  const next = [...defs];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Papéis ainda sem coluna, na ordem do seletor. */
export function freeRoles(
  defs: readonly IColumnDef[],
  roles: readonly ColumnRole[]
): ColumnRole[] {
  const used = new Set(defs.map((d) => d.role));
  return roles.filter((r) => !used.has(r));
}

/**
 * Dá para tirar a coluna da lista? Coluna sem papel, sempre (a perda de dados
 * passa pela confirmação). Coluna com papel só enquanto não foi salva: ainda
 * não há dados nem ficha apontando para ela. O Nome é obrigatório: nunca sai.
 * `originalIds`: os ids que a categoria já tinha ao abrir o editor.
 */
export function isColumnRemovable(
  def: Pick<IColumnDef, 'id' | 'role'>,
  originalIds: ReadonlySet<string>
): boolean {
  if (def.role === 'name') return false;
  return canRemoveColumn(def) || !originalIds.has(def.id);
}

export const canAddColumn = (defs: readonly unknown[]): boolean =>
  defs.length < MAX_COLUMNS;

/**
 * Troca os ids provisórios pelo derivado do rótulo (único, válido, nunca
 * chave proibida). Os ids que já existiam não mudam.
 */
export function finalizeIds(
  defs: readonly IColumnDef[],
  savedIds: ReadonlySet<string>
): IColumnDef[] {
  const taken = new Set(
    defs.filter((d) => savedIds.has(d.id)).map((d) => d.id)
  );
  return defs.map((def) => {
    if (savedIds.has(def.id)) return def;
    const id = generateColumnId(def.label, taken);
    taken.add(id);
    return { ...def, id };
  });
}

/** Erros que dá para ver antes de mandar (o servidor valida de novo). */
export function validateDefs(
  defs: readonly IColumnDef[]
): Record<string, string> {
  const errors: Record<string, string> = {};
  const seen = new Set<string>();
  for (const def of defs) {
    const label = def.label.trim();
    const key = label.toLowerCase();
    if (!label) errors[def.id] = 'Dê um rótulo à coluna.';
    else if (label.length > MAX_LABEL) {
      errors[def.id] = `O rótulo passa de ${MAX_LABEL} caracteres.`;
    } else if (seen.has(key)) {
      errors[def.id] = `Já existe uma coluna “${label}”. Use outro rótulo.`;
    }
    seen.add(key);
    if (!errors[def.id] && def.type === 'select') {
      const options = (def.options ?? []).map((o) => o.trim());
      if (options.filter(Boolean).length < 2) {
        errors[def.id] = 'Uma lista precisa de pelo menos 2 opções.';
      } else if (options.some((o) => !o)) {
        errors[def.id] = 'Toda opção precisa de um texto.';
      } else if (new Set(options).size !== options.length) {
        errors[def.id] = 'Há opções repetidas.';
      }
    }
    if (!errors[def.id] && !COLUMN_ID_PATTERN.test(def.id)) {
      errors[def.id] = 'Identificador inválido.';
    }
  }
  return errors;
}

/**
 * Leva a mensagem do servidor (`Coluna "Cor": …`, várias juntas) até a coluna
 * certa. O que não casa com nenhuma volta em `general`.
 */
export function mapServerColumnErrors(
  message: string,
  defs: readonly IColumnDef[]
): { byColumn: Record<string, string>; general: string | null } {
  const byColumn: Record<string, string> = {};
  let rest = message;
  const pattern = /Coluna (?:"([^"]*)"|(\d+)): ([^.]*\.)/g;
  for (const match of message.matchAll(pattern)) {
    const [whole, label, index, text] = match;
    const def = label
      ? defs.find((d) => d.label.trim() === label)
      : defs[Number(index) - 1];
    if (!def) continue;
    byColumn[def.id] = byColumn[def.id] ? `${byColumn[def.id]} ${text}` : text;
    rest = rest.replace(whole, '');
  }
  const general = rest.replace(/\s+/g, ' ').trim();
  return { byColumn, general: general || null };
}
