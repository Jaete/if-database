/** "02/12/2026 às 14:32", São Paulo time (server and browser must agree). */
export function formatWhen(iso: string | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const part = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => part.find((p) => p.type === type)?.value ?? '';
  return `${get('day')}/${get('month')}/${get('year')} às ${get('hour')}:${get('minute')}`;
}

/** "A, B e C"; long lists collapse to a count. */
export function joinNames(names: readonly string[], max = 4): string {
  if (names.length > max) return `${names.length} seções`;
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

/** Short text for a value in the conflict diff. */
export function formatValue(value: unknown): string {
  if (value === undefined) return '(vazio)';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const clean = text === '' ? '(vazio)' : text;
  return clean.length > 140 ? `${clean.slice(0, 140)}…` : clean;
}
