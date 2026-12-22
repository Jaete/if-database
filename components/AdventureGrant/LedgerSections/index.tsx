'use client';

import type { ILedgerEntryView } from '@/services/adventure.service';
import { useCssHandles } from '@/hooks/useCssHandles';
import { splitLedgerByPost } from '@/lib/adventureGrantForm';
import { LEDGER_MAX } from '@/lib/adventureLedger';
import AdventureLedgerList from '../../AdventureLedgerList';
import LedgerSectionsHandles from './handles';

interface IProps {
  ledger: ILedgerEntryView[];
  post: number;
  canEdit: boolean;
  editingId?: string | null;
  editableKind?: 'xp' | 'item';
  onEdit?: (entry: ILedgerEntryView) => void;
  onDelete?: (entry: ILedgerEntryView) => Promise<string | null>;
}

/** The entries tied to this forum post, and the rest of the adventure folded. */
const LedgerSections = ({
  ledger,
  post,
  canEdit,
  editingId,
  editableKind,
  onEdit,
  onDelete,
}: IProps) => {
  const handles = useCssHandles(LedgerSectionsHandles);
  const { here, others } = splitLedgerByPost(ledger, post);
  const open = here.filter((e) => e.status === 'open').length;
  const list = (entries: ILedgerEntryView[], empty: string) => (
    <AdventureLedgerList
      entries={entries}
      canEdit={canEdit}
      editingId={editingId}
      editableKind={editableKind}
      emptyText={empty}
      onEdit={onEdit}
      onDelete={onDelete}
    />
  );

  return (
    <section>
      <h2>
        Lançamentos deste post
        <small>
          post #{post}
          {here.length > 0 && ` · ${open} em aberto`}
        </small>
      </h2>
      {list(here, 'Nada lançado neste post ainda.')}
      {others.length > 0 && (
        <details className={handles.adventureGrantMore}>
          <summary>
            Outros lançamentos da aventura
            <small className={handles.adventureGrantMoreCount}>
              {others.length} em outros posts · {ledger.length} de {LEDGER_MAX}{' '}
              na aventura
            </small>
          </summary>
          {list(others, '')}
        </details>
      )}
    </section>
  );
};

export default LedgerSections;
