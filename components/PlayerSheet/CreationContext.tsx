'use client';

import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import type { IDraftBody } from '@/services/creation.service';
import type { getCreation, rollAttributes } from '@/services/creation.service';
import type { CreationStep, PlayerStatus } from '@/lib/creation';

/**
 * A criação da ficha: o rascunho, quem pode mexer nele e a tela aberta por
 * cima da ficha. Local ao organismo, como o LevelUpContext.
 *
 * Os tipos do serviço entram só como TIPO, então nada do servidor chega ao
 * pacote do navegador.
 */

export type CreationPayload = Awaited<ReturnType<typeof getCreation>>;
export type AttributeRoll = Awaited<ReturnType<typeof rollAttributes>>;

export type CreationView = 'sheet' | 'rite' | 'wizard' | 'review';
export type WizardStep = CreationStep | 'tecnicas' | 'revisao';

export interface ICreation {
  status?: PlayerStatus;
  /** A conta é a dona da ficha. */
  isOwner: boolean;
  isStaff: boolean;
  /** Pode mexer no rascunho agora (dona até a aprovação, admin sempre). */
  canEdit: boolean;
  /** O servidor recusou mostrar o rascunho: é visitante. */
  forbidden: boolean;
  loaded: boolean;
  /** While not loaded: still waiting to know who is looking. */
  identifying: boolean;
  /** The draft (or who is looking) could not be read. */
  failed: boolean;
  retryLoad: () => void;
  /** Choices the server has not yet recomputed the sheet for. */
  recalculating: { race: boolean; choice: boolean; klass: boolean };
  /** A failed save or re-read can be asked for again now. */
  canRetry: boolean;
  retrySync: () => Promise<void>;
  data: CreationPayload | null;
  /** A ficha do rascunho, com o que ainda não voltou do servidor. */
  player: IPublicPlayer | null;
  view: CreationView;
  step: WizardStep;
  setStep: (step: WizardStep) => void;
  openRite: () => void;
  openWizard: (step?: WizardStep) => void;
  openReview: () => void;
  /** "Aprovar com ajustes": a staff edita a ficha e salvar a aprova. */
  adjusting: boolean;
  startAdjust: () => void;
  cancelAdjust: () => void;
  close: () => void;
  /** Salva um passo (debounce); o servidor devolve o rascunho refeito. */
  patch: (body: IDraftBody) => void;
  /** Changes on every race change or pick; compare after an await. */
  raceVersion: () => number;
  /** Marks a race pick still loading, so it overrides older ones. */
  claimRace: () => number;
  /** Há alterações esperando o envio ou a resposta. */
  saving: boolean;
  /** O envio falhou: as alterações são reenviadas sozinhas. */
  unsaved: boolean;
  /** Falha do último salvamento, ou aviso de regra. */
  error: string;
  clearError: () => void;
  rollAttributes: () => Promise<AttributeRoll | null>;
  rollGil: () => Promise<AttributeRoll | null>;
  /** Repeating it returns the same result. */
  rollOrigin: () => Promise<CreationPayload | null>;
  /** The city picked instead of rolling; final for the player. */
  chooseOrigin: (slug: string) => Promise<boolean>;
  /** Accepts or refuses the offered evolution; final for the player. */
  answerEvolution: (accept: boolean) => Promise<boolean>;
  submit: () => Promise<boolean>;
  approve: () => Promise<boolean>;
  returnSheet: (notes: string, steps: string[]) => Promise<boolean>;
  busy: boolean;
}

const noop = async () => null;

const CreationContext = createContext<ICreation>({
  isOwner: false,
  isStaff: false,
  canEdit: false,
  forbidden: false,
  loaded: false,
  identifying: false,
  failed: false,
  retryLoad: () => {},
  recalculating: { race: false, choice: false, klass: false },
  canRetry: false,
  retrySync: async () => {},
  data: null,
  player: null,
  view: 'sheet',
  step: 'identidade',
  setStep: () => {},
  openRite: () => {},
  openWizard: () => {},
  openReview: () => {},
  adjusting: false,
  startAdjust: () => {},
  cancelAdjust: () => {},
  close: () => {},
  patch: () => {},
  raceVersion: () => 0,
  claimRace: () => 0,
  saving: false,
  unsaved: false,
  error: '',
  clearError: () => {},
  rollAttributes: noop,
  rollGil: noop,
  rollOrigin: noop,
  chooseOrigin: async () => false,
  answerEvolution: async () => false,
  submit: async () => false,
  approve: async () => false,
  returnSheet: async () => false,
  busy: false,
});

export const useCreation = () => useContext(CreationContext);

export const CreationProvider = ({
  value,
  children,
}: {
  value: ICreation;
  children: ReactNode;
}) => (
  <CreationContext.Provider value={value}>{children}</CreationContext.Provider>
);
