import type { TRuleKey } from '@/lib/diceGame/rules';

interface IRow {
  key: TRuleKey;
  label: string;
  points: string;
  /** Points of the example dice, where `points` is a formula. */
  example?: string;
  dice: number[];
}

export const RULES_TABLE: IRow[] = [
  { key: 's1', label: 'Cada 1', points: '100', dice: [1] },
  { key: 's5', label: 'Cada 5', points: '50', dice: [5] },
  { key: 't1', label: 'Trinca de 1', points: '1.000', dice: [1, 1, 1] },
  {
    key: 't',
    label: 'Trinca de 2 a 6',
    points: 'valor × 100',
    example: '400',
    dice: [4, 4, 4],
  },
  {
    key: 'more',
    label: 'Cada igual a mais',
    points: 'dobra',
    example: '800',
    dice: [4, 4, 4, 4],
  },
  {
    key: 'r15',
    label: 'Sequência de 1 a 5',
    points: '500',
    dice: [1, 2, 3, 4, 5],
  },
  {
    key: 'r26',
    label: 'Sequência de 2 a 6',
    points: '750',
    dice: [2, 3, 4, 5, 6],
  },
  {
    key: 'r16',
    label: 'Sequência de 1 a 6',
    points: '1.500',
    dice: [1, 2, 3, 4, 5, 6],
  },
];
