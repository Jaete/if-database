import { applyModifiers } from '@/hooks/useCssHandles';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

/** Class of the screen's buttons (`avBtn`), shared by its sub-components. */
export function buttonClass(variant: Variant, size?: 'sm' | 'wide'): string {
  const classes = ['avBtn', applyModifiers('avBtn', variant)];
  if (size) classes.push(applyModifiers('avBtn', size));
  return classes.join(' ');
}
