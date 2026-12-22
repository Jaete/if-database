'use client';

import type { ILedgerEntryView } from '@/services/adventure.service';
import { useCssHandles } from '@/hooks/useCssHandles';
import { openAdventureScreen } from '@/lib/embedHost';
import AdventureLedgerList from '../AdventureLedgerList';
import { AlertIcon } from '../Icons';
import LevelUpButton from '../LevelUpButton';
import AdventureHeldEntriesHandles from './handles';
import '@/styles/components/adventureHeldEntries.scss';

interface IProps {
  /** Full name of the character that cannot leave. */
  name: string;
  /** The open entries that hold her. */
  entries: ILedgerEntryView[];
  topicId: number;
  /** Origin of the forum that hosts the panel; the screens open in its modal. */
  forumOrigin?: string;
  /**
   * The narrator's screens (embed): edit, delete and the "only for her"
   * shortcuts. The admin app only reads the entries.
   */
  canEdit: boolean;
  /** Sheet id, for the shortcuts. */
  playerId: string;
  /** Deletes an entry; resolves to an error message, or null on success. */
  onDelete?: (entry: ILedgerEntryView) => Promise<string | null>;
  onKeep: () => void;
}

/**
 * Why a character cannot leave the group: open ledger entries still hold her.
 * The narrator can edit or delete them right here, or record something just
 * for her; the finish delivers it.
 */
const AdventureHeldEntries = ({
  name,
  entries,
  topicId,
  forumOrigin,
  canEdit,
  playerId,
  onDelete,
  onKeep,
}: IProps) => {
  const handles = useCssHandles(AdventureHeldEntriesHandles);
  const first = name.split(' ')[0];
  // The panel does not know which post it sits in: the post of her most
  // recent entry is the one the shortcuts use (an entry is always tied to one).
  const post =
    [...entries]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .find((e) => e.forumPostId !== undefined)?.forumPostId ?? 0;
  const base = `/embed/aventura/${topicId}`;
  const open = (path: string) =>
    openAdventureScreen(forumOrigin, `${base}/${path}`);

  return (
    <div className={handles.adventureHeld} role="alert">
      <h4 className={handles.adventureHeldTitle}>
        <AlertIcon />
        {first} não pode sair do grupo: tem {entries.length}{' '}
        {entries.length === 1 ? 'lançamento' : 'lançamentos'} em aberto.
      </h4>
      <p className={handles.adventureHeldText}>
        {canEdit
          ? `Tire ${first} de cada um (editar) ou apague-os. Se ela sai antes do fim e deve levar algo, lance só para ela e entregue na finalização.`
          : `Peça ao narrador para tirar ${first} de cada um ou apagar os lançamentos, no tópico da aventura.`}
      </p>
      <AdventureLedgerList
        entries={entries}
        canEdit={canEdit}
        onEdit={(entry) => {
          const at = entry.forumPostId ?? post;
          if (at) {
            open(
              `dar-${entry.kind === 'xp' ? 'xp' : 'item'}?post=${at}&edit=${entry.id}`
            );
          }
        }}
        onDelete={onDelete}
      />
      <div className={handles.adventureHeldActs}>
        {canEdit && post > 0 && (
          <>
            <LevelUpButton
              onClick={() => open(`dar-xp?post=${post}&only=${playerId}`)}
            >
              Lançar XP só para {first}
            </LevelUpButton>
            <LevelUpButton
              onClick={() => open(`dar-item?post=${post}&only=${playerId}`)}
            >
              Lançar item só para {first}
            </LevelUpButton>
          </>
        )}
        <LevelUpButton variant="ghost" onClick={onKeep}>
          Manter no grupo
        </LevelUpButton>
      </div>
    </div>
  );
};

export default AdventureHeldEntries;
