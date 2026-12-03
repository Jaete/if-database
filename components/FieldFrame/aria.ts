/** Ids dos textos de apoio de um campo, derivados do id do controle. */
export const fieldHintId = (id: string) => `${id}-hint`;
export const fieldErrorId = (id: string) => `${id}-error`;
export const fieldLabelId = (id: string) => `${id}-label`;

/** Atributos do controle que ligam dica e erro ao campo. */
export const fieldAria = (
  id: string,
  { hasHint, error }: { hasHint: boolean; error?: string | null }
) => ({
  'aria-describedby':
    [hasHint && fieldHintId(id), error && fieldErrorId(id)]
      .filter(Boolean)
      .join(' ') || undefined,
  'aria-invalid': error ? (true as const) : undefined,
});
