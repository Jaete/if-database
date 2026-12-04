'use client';

import type { PortalShortcut } from '@/db/portal/portal';
import { useCssHandles } from '@/hooks/useCssHandles';
import { PORTAL_SHORTCUTS, PORTAL_SHORTCUT_KEYS } from '@/lib/portalFeeds';
import { fieldLabelId } from '../../FieldFrame/aria';
import { ReplyIcon, SearchIcon } from '../../Icons';
import SwitchField from '../../SwitchField';
import FeedShortcutsHandles from './handles';
import '@/styles/components/feedShortcuts.scss';

interface IProps {
  id: string;
  label: string;
  hint?: string;
  /** Shortcuts that are on (`shortcuts` of the block; absent = none). */
  value: readonly PortalShortcut[];
  onChange: (next: PortalShortcut[]) => void;
}

const TEXT: Record<PortalShortcut, string> = {
  mine: 'As mensagens de quem está com a sessão aberta no fórum. Para visitantes, o fórum pede login.',
  unanswered: 'Os tópicos que ainda esperam a primeira resposta.',
};

const ICONS = { mine: <SearchIcon />, unanswered: <ReplyIcon /> } as const;

/** The two fixed forum links under the list: one switch each, and what they look like. */
const FeedShortcuts = ({ id, label, hint, value, onChange }: IProps) => {
  const handles = useCssHandles(FeedShortcutsHandles);
  const on = PORTAL_SHORTCUT_KEYS.filter((key) => value.includes(key));

  const toggle = (key: PortalShortcut, checked: boolean) =>
    onChange(
      PORTAL_SHORTCUT_KEYS.filter((other) =>
        other === key ? checked : value.includes(other)
      )
    );

  return (
    <div
      className={handles.feedShortcuts}
      id={id}
      role="group"
      aria-labelledby={fieldLabelId(id)}
      tabIndex={-1}
    >
      <b id={fieldLabelId(id)}>{label}</b>
      {hint && <p className={handles.feedShortcutsHint}>{hint}</p>}
      {PORTAL_SHORTCUT_KEYS.map((key) => (
        <div key={key} className={handles.feedShortcutsRow}>
          <SwitchField
            id={`${id}-${key}`}
            label={PORTAL_SHORTCUTS[key].label}
            hint={TEXT[key]}
            checked={value.includes(key)}
            onChange={(checked) => toggle(key, checked)}
          />
          <code className={handles.feedShortcutsLink}>
            {PORTAL_SHORTCUTS[key].href}
          </code>
        </div>
      ))}
      <div aria-live="polite">
        {on.length > 0 && (
          <div className={handles.feedShortcutsPreview}>
            <span className={handles.feedShortcutsPreviewTitle}>
              Prévia: abaixo da lista, na home e em “Ver todas”
            </span>
            {on.map((key) => (
              <span key={key} className={handles.feedShortcutsChip}>
                {ICONS[key]}
                {PORTAL_SHORTCUTS[key].label}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default FeedShortcuts;
