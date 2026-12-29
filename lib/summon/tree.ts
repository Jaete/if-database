/**
 * The tree of forms. A form comes from its `parentId`, which is listed before
 * it; without one, from the previous form of the main line. Pure.
 */
import type { ISummonForm } from '../../db/summons/summon';

type TNode = Pick<ISummonForm, 'id' | 'parentId' | 'hidden'>;

/** Index of the form that form `index` comes from; -1 for none. */
export function originIndex(forms: TNode[], index: number): number {
  const parentId = forms[index]?.parentId;
  for (let i = index - 1; i >= 0; i--) {
    if (parentId ? forms[i].id === parentId : !forms[i].parentId) return i;
  }
  return -1;
}

/** From the first ancestor down to the form itself. */
export function lineageOf<T extends TNode>(forms: T[], index: number): T[] {
  const line: T[] = [];
  for (let i = index; i >= 0; i = originIndex(forms, i)) {
    if (forms[i]) line.unshift(forms[i]);
    else break;
  }
  return line;
}

/** Marked as hidden, or coming from a hidden one. */
export function hiddenFormIds(forms: TNode[]): Set<string> {
  const hidden = new Set<string>();
  forms.forEach((form, i) => {
    const origin = forms[originIndex(forms, i)];
    if (form.hidden || (origin && hidden.has(origin.id))) hidden.add(form.id);
  });
  return hidden;
}

/**
 * The form a reader sees in place of `formId`: itself, or the nearest visible
 * ancestor. An unknown id comes back as it is.
 */
export function visibleFormId(forms: TNode[], formId: string): string {
  const index = forms.findIndex((f) => f.id === formId);
  const hidden = hiddenFormIds(forms);
  if (index < 0 || !hidden.has(formId)) return formId;
  const seen = lineageOf(forms, index)
    .reverse()
    .find((f) => !hidden.has(f.id));
  return (seen ?? forms.find((f) => !hidden.has(f.id)) ?? forms[0]).id;
}
