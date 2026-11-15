'use client';

import {
  SLOT_KEYS,
  readInventory,
  type Equipment,
  type IInventoryLine,
} from '@/lib/sheetItems';
import { useEditing } from './EditingContext';

/**
 * O equipamento como o rascunho o vê: os 8 espaços, o inventário e o texto das
 * Anotações. Lê espaço por espaço porque o rascunho é por caminho
 * (`equipment.hand`): ler `equipment` inteiro devolveria só o que está gravado.
 */
export const useEquipmentDraft = (): {
  slots: Equipment;
  inventory: IInventoryLine[];
  backpack: string;
} => {
  const { read } = useEditing();
  const slots: Equipment = {};
  for (const key of SLOT_KEYS) slots[key] = read(`equipment.${key}`);
  return {
    slots,
    inventory: readInventory(read('equipment.inventory')),
    backpack: String(read<string>('equipment.backpack') ?? ''),
  };
};
