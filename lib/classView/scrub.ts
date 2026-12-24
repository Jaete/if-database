/**
 * Public texts cite other powers by editorial code. For readers who are not
 * staff the code becomes the power's name, or goes away.
 */
const CODE = /\bP\d{1,3}\b/;

function scrubText(text: string, names: Map<string, string>): string {
  if (!CODE.test(text)) return text;
  return (
    text
      // "(P12)" and "(P12–P14)" only repeat what the sentence already says.
      .replace(/\s*\(P\d{1,3}(?:\s*[–-]\s*P\d{1,3})?\)/g, '')
      // A note asking to check codes is editorial: the sentence goes.
      .replace(/[^.]*\bconferir\b[^.]*\bP\d{1,3}\b[^.]*\.?/gi, '')
      .replace(/\bP\d{1,3}\b/g, (code) => names.get(code) ?? '')
      .replace(/ {2,}/g, ' ')
      .trim()
  );
}

export function scrubCodes<T>(value: T, names: Map<string, string>): T {
  if (typeof value === 'string') return scrubText(value, names) as T;
  if (Array.isArray(value)) {
    return value.map((item) => scrubCodes(item, names)) as T;
  }
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, scrubCodes(item, names)])
  ) as T;
}
