import { applyModifiers } from '@/hooks/useCssHandles';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

/** Class of the buttons of the accounts screens and switcher (`cvBtn`). */
export function buttonClass(variant: Variant): string {
  return `cvBtn ${applyModifiers('cvBtn', variant)}`;
}
