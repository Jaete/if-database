import type { ItemSlot } from '@/db/items/item.d';

/** Os pedidos de item: um espaço do equipamento, ou o inventário. */
export type ItemRequest =
  | { kind: 'item-slot'; slot: ItemSlot }
  | { kind: 'inventory' };

/** The owner buying from the shop straight into the sheet. */
export type BuyRequest = { kind: 'buy' };

/** O que a ficha pede ao abrir a camada de escolha. */
export type CatalogRequest = ClassicRequest | ItemRequest | BuyRequest;

export const isItemRequest = (
  request: CatalogRequest
): request is ItemRequest =>
  request.kind === 'item-slot' || request.kind === 'inventory';

/** Os pedidos dos catálogos de classe, raça, magia e talento. */
export type ClassicRequest =
  | {
      kind: 'race';
      /**
       * `mixed`: abre direto a página do Mestiço (revisar a mestiçagem).
       * `current`: abre a página da raça de hoje (ajustar a sub-raça).
       */
      focus?: 'mixed' | 'current';
      /** Part of the mixed review to open on (staff). */
      part?: 'concessoes';
      /**
       * Opened from the creation: a point-based Mestiço is put together in the
       * race step, so its pickers are read-only here.
       */
      creation?: boolean;
      /** Opens straight on a race's page, only to read it. */
      read?: { slug: string; name: string };
    }
  | { kind: 'class' }
  | { kind: 'archetype' }
  | {
      kind: 'spells';
      circle?: number;
      /** Class 2.0 at creation: the sheet has no slot table to read. */
      repertoire?: {
        cantrips: number;
        spells: number;
        maxCircle: number;
        opensAt: number[];
        granted?: Record<string, string[]>;
      };
    }
  | { kind: 'talents'; at: number };

/** Uma tela empilhada: a lista, a página de uma raça, ou uma origem. */
export interface ICatalogScreen {
  id: string;
  label: string;
  /** Só nas raças: a página aberta e se é a de uma origem do Mestiço. */
  slug?: string;
  mode?: 'pick' | 'origin';
}

/** Uma linha de "A ficha ganha" / "Sai da ficha" na bandeja. */
export interface ITrayLine {
  text: string;
  hint?: string;
}

export interface ITrayInfo {
  /** "Elfo → Mestiço (Elfos + Humanos)". Vazio quando nada mudou. */
  before: string;
  after: string;
  gains: ITrayLine[];
  removes: ITrayLine[];
  warnings: string[];
  changed: boolean;
  /**
   * Leaving now drops something picked by hand. Absent means `changed`; a race
   * page that is only being read changes the tray without leaving it pending.
   */
  pending?: boolean;
  /** O botão de aplicar fica desligado (nada mudou, ou falta o essencial). */
  canApply: boolean;
  applyLabel: string;
  /** Aplicar leva algo que não volta. */
  danger?: boolean;
  /** Trocar de classe pede uma segunda confirmação, na própria bandeja. */
  confirmRemoval: boolean;
}
