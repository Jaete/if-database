'use client';

import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { IEventView } from '@/services/levelUp.service';
import type {
  IKitLevelPlan,
  IKitSealChoices,
  ILevelPlan,
  ISealChoices,
} from '@/lib/levelUp';
import type { TRetrainPick } from '@/lib/classRules/retrain';
import type { IPublicPlayer } from '@/db/players/publicFields';
import type { IPickAnswers } from '@/services/pendingPicks.service';

/**
 * A subida de nível e a XP da ficha: quem vê o quê, o histórico, e a tela que
 * está aberta por cima da ficha. Local ao organismo, como o EditingContext.
 *
 * Os tipos do serviço entram só como TIPO (`import type`), então nada do
 * servidor chega ao pacote do navegador.
 */

export type LevelView =
  | 'sheet'
  | 'grant'
  | 'rite'
  | 'level'
  | 'sealed'
  /** Class 2.0: the archetype taken after its level. */
  | 'archetype'
  /** Class 2.0: one choice over the sheet (`pickRequest`). */
  | 'pick';

export type TPickRequest =
  /** `slot` is the index of the technique slot on the sheet. */
  | { kind: 'technique'; slot: number }
  | { kind: 'archetype' }
  | { kind: 'choice'; setId: string }
  /** Class 2.0: pick a spell from the grimoire, or write one by hand. */
  | { kind: 'spells' }
  | { kind: 'writeSpell' };

export interface ILateArchetype {
  archetypeId: string;
  retrain?: TRetrainPick[];
  choices: { setId: string; optionId: string }[];
  updatedAt?: string | Date;
}

export interface IKitAnswers {
  techniques?: TRetrainPick[];
  choices?: { setId: string; optionId: string }[];
}

export interface IGrantPayload {
  amount: number;
  reason: string;
  lines: { line: string; value: number }[];
  reversalOf?: string;
  /** Free-value entries, each with its written reason. */
  freeValues?: { xp: number; reason: string }[];
}

export interface ISealedInfo {
  level: number;
  got: string[];
  hpGain: number;
}

export interface IHpRollResult {
  rollId: string;
  result: number;
  die: number;
  at: string;
  byUsername: string;
}

export interface ILevelUp {
  access: { isStaff: boolean; isOwner: boolean };
  /** The server has answered (or given up answering) who is looking. */
  accessReady: boolean;
  accessFailed: boolean;
  retryAccess: () => void;
  history: IEventView[];
  /** XP e nível derivados da ficha. */
  progress: {
    level: number;
    earned: number;
    pending: number;
    pool: number;
    into: number;
    needed: number | null;
  };
  view: LevelView;
  plan: ILevelPlan | null;
  /** The plan of a class 2.0; `plan` is null then. */
  kitPlan: IKitLevelPlan | null;
  /** Reads the class 2.0 plan again, as seen with `archetype`. */
  refreshKitPlan: (archetype?: string | null) => Promise<void>;
  /** The sheet changed while the choices were being made (409). */
  conflict: boolean;
  /** The plan cannot be read again: the level is gone from under it. */
  planLost: boolean;
  pickRequest: TPickRequest | null;
  openPick: (request: TPickRequest) => void;
  openArchetype: () => void;
  chooseArchetype: (body: ILateArchetype) => Promise<boolean>;
  sealedInfo: ISealedInfo | null;
  busy: boolean;
  error: string;
  /** Edição de um nível selado pelo admin (o plano é o do nível, sem o efeito dele). */
  editingLevel: number | null;
  openGrant: (prefill?: Partial<IGrantPayload>) => void;
  grantPrefill: Partial<IGrantPayload> | null;
  openRite: () => void;
  startLevel: () => Promise<void>;
  startEdit: (level: number) => Promise<void>;
  close: () => void;
  grant: (payload: IGrantPayload) => Promise<boolean>;
  roll: (
    pool?: 'hp' | 'energy' | 'mana',
    archetypeId?: string | null
  ) => Promise<IHpRollResult | null>;
  seal: (
    choices: ISealChoices | IKitSealChoices,
    reason?: string
  ) => Promise<boolean>;
  reopen: (level: number, reason: string) => Promise<boolean>;
  markSeen: (section: string) => void;
  /**
   * O dono responde escolhas pendentes e elas são gravadas na hora. Devolve a
   * mensagem de erro do servidor, ou `null` se deu certo. Não mexe em `busy` nem
   * em `error`: esses são da subida de nível.
   */
  answerPicks: (answers: IPickAnswers | IKitAnswers) => Promise<string | null>;
  clearError: () => void;
  /** Takes what a write made outside the draft gave back. */
  absorb: (data: { player?: IPublicPlayer; history?: IEventView[] }) => void;
  /** Success of a write that went straight to the sheet. */
  notice: string;
  showNotice: (text: string) => void;
  player: IPublicPlayer;
}

const noop = async () => {};

const LevelUpContext = createContext<ILevelUp>({
  access: { isStaff: false, isOwner: false },
  accessReady: false,
  accessFailed: false,
  retryAccess: () => {},
  history: [],
  progress: { level: 1, earned: 1, pending: 0, pool: 0, into: 0, needed: null },
  view: 'sheet',
  plan: null,
  kitPlan: null,
  refreshKitPlan: noop,
  conflict: false,
  planLost: false,
  pickRequest: null,
  openPick: () => {},
  openArchetype: () => {},
  chooseArchetype: async () => false,
  sealedInfo: null,
  busy: false,
  error: '',
  editingLevel: null,
  openGrant: () => {},
  grantPrefill: null,
  openRite: () => {},
  startLevel: noop,
  startEdit: noop,
  close: () => {},
  grant: async () => false,
  roll: async () => null,
  seal: async () => false,
  reopen: async () => false,
  markSeen: () => {},
  answerPicks: async () => 'Indisponível.',
  clearError: () => {},
  absorb: () => {},
  notice: '',
  showNotice: () => {},
  player: {} as IPublicPlayer,
});

export const useLevelUp = () => useContext(LevelUpContext);

export const LevelUpProvider = ({
  value,
  children,
}: {
  value: ILevelUp;
  children: ReactNode;
}) => (
  <LevelUpContext.Provider value={value}>{children}</LevelUpContext.Provider>
);
