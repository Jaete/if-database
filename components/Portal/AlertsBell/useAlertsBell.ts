'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { FocusEvent } from 'react';

import { alertLabel, type AlertOp, type IBellAlert } from '@/lib/portalAlerts';

const STRIP_MS = 8000;

export function useAlertsBell({
  alerts,
  dismissed,
  seen,
  read,
  onMark,
}: {
  alerts: IBellAlert[];
  dismissed: string[];
  seen: string[];
  read: string[];
  onMark: (op: AlertOp, ids: string[]) => void;
}) {
  const [open, setOpenState] = useState(false);
  // Dismissed while the panel is open: the row stays, with "Desfazer".
  const [quiet, setQuiet] = useState<string[]>([]);
  const [stripIds, setStripIds] = useState<string[]>([]);
  const [voice, setVoice] = useState('');
  // Bumped when the tab or the window comes back, to try the strip again.
  const [wake, setWake] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<{ attr: string; id: string } | null>(null);

  const active = alerts.filter((a) => !dismissed.includes(a.id));
  const rows = alerts.filter(
    (a) => !dismissed.includes(a.id) || quiet.includes(a.id)
  );
  const shown = active.filter((a) => stripIds.includes(a.id));
  // Not yet seen in the strip.
  const pending = active.filter(
    (a) => !seen.includes(a.id) && !stripIds.includes(a.id)
  );
  const pendingKey = pending.map((a) => a.id).join(' ');
  // Not yet read in the panel: the number on the bell.
  const unread = active.filter((a) => !read.includes(a.id));
  const unreadKey = unread.map((a) => a.id).join(' ');
  const shownKey = shown.map((a) => a.id).join(' ');

  const showPending = useEffectEvent(() => {
    if (!pending.length) return;
    const first = pending[0];
    setVoice(`Aviso novo: ${alertLabel(first)} ${first.title}.`);
    const ids = pending.map((a) => a.id);
    if (!open) {
      if (document.visibilityState === 'hidden') return;
      setStripIds((prev) => [...prev, ...ids]);
    }
    onMark('seen', ids);
  });

  useEffect(() => {
    if (!pendingKey) return;
    const timer = window.setTimeout(showPending, 60);
    return () => window.clearTimeout(timer);
  }, [pendingKey, open, wake]);

  // An open panel reads what it lists, what arrives while it is open included.
  const markRead = useEffectEvent(() => {
    onMark(
      'read',
      unread.map((a) => a.id)
    );
  });

  useEffect(() => {
    if (open && unreadKey) markRead();
  }, [open, unreadKey]);

  // The strip leaves after 8 s, unless hovered, focused or in a hidden tab.
  useEffect(() => {
    if (!shownKey) return;
    let timer: number;
    const arm = () => {
      timer = window.setTimeout(() => {
        if (
          document.visibilityState === 'hidden' ||
          stripRef.current?.matches(':hover, :focus-within')
        ) {
          arm();
        } else {
          setStripIds([]);
        }
      }, STRIP_MS);
    };
    arm();
    return () => window.clearTimeout(timer);
  }, [shownKey]);

  const setOpen = (next: boolean) => {
    if (next === open) return;
    if (next) {
      setStripIds([]);
      if (pending.length) {
        onMark(
          'seen',
          pending.map((a) => a.id)
        );
      }
    } else {
      setQuiet([]);
    }
    setOpenState(next);
  };

  const onEscape = useEffectEvent(() => {
    if (open) {
      setOpen(false);
      buttonRef.current?.focus();
    } else if (shown.length) {
      setStripIds([]);
    }
  });

  const onOutsideClick = useEffectEvent((target: Node) => {
    if (rootRef.current?.contains(target)) return;
    if (stripRef.current?.contains(target)) return;
    setOpen(false);
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onEscape();
    };
    // Capture: the clicked node is still in the tree.
    const onClick = (event: MouseEvent) => onOutsideClick(event.target as Node);
    const onWake = () => setWake((n) => n + 1);
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick, true);
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, []);

  // "Dispensar" and "Desfazer" replace each other: focus follows.
  useEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    const button = rootRef.current?.querySelector<HTMLButtonElement>(
      `button[${next.attr}="${next.id}"]`
    );
    (button ?? buttonRef.current)?.focus({ preventScroll: true });
  });

  return {
    rootRef,
    buttonRef,
    stripRef,
    open,
    rows,
    shown,
    voice,
    count: unread.length,
    total: active.length,
    toggle: () => setOpen(!open),
    openFromStrip: () => {
      setOpen(true);
      buttonRef.current?.focus({ preventScroll: true });
    },
    closeStrip: () => setStripIds([]),
    onBlur: (event: FocusEvent<HTMLDivElement>) => {
      const next = event.relatedTarget;
      if (next && !event.currentTarget.contains(next)) setOpen(false);
    },
    // "Ir para o tópico" also dismisses. Only after the click: a link that left
    // the page is not followed.
    follow: (id: string) => {
      window.setTimeout(() => {
        onMark('dismiss', [id]);
        setStripIds([]);
        setQuiet([]);
        setOpenState(false);
      }, 0);
    },
    dismiss: (id: string) => {
      setQuiet((prev) => [...prev, id]);
      focusNext.current = { attr: 'data-undo', id };
      onMark('dismiss', [id]);
    },
    restore: (id: string) => {
      setQuiet((prev) => prev.filter((other) => other !== id));
      focusNext.current = { attr: 'data-dismiss', id };
      onMark('restore', [id]);
    },
  };
}
