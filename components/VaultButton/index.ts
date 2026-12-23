import { applyModifiers } from '@/hooks/useCssHandles';
import VaultButtonHandles from './handles';
import '@/styles/components/vaultButton.scss';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const [base] = VaultButtonHandles;

/** Class of the buttons of the accounts screens and switcher. */
export function buttonClass(variant: Variant): string {
  return `${base} ${applyModifiers(base, variant)}`;
}
