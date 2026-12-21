'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  ChevronDownIcon,
  DownloadIcon,
  ForumIcon,
  SheetManyIcon,
  SheetOneIcon,
  BbcodeIcon,
} from '../../../Icons';
import ItemButton from '../../../ItemButton';
import SourceHandles from './handles';

interface IProps {
  onForum: () => void;
  onSingle: () => void;
  onMany: () => void;
  onBbcode: () => void;
}

/** "Importar ▾": de onde vêm os itens (fórum, planilha ou BBCode). */
const Source = ({ onForum, onSingle, onMany, onBbcode }: IProps) => {
  const handles = useCssHandles(SourceHandles);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const close = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const pick = (action: () => void) => {
    setOpen(false);
    action();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const items = Array.from(
      rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []
    );
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      rootRef.current?.querySelector<HTMLElement>('button')?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(at + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(at - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const item = (
    icon: ReactNode,
    title: string,
    hint: string,
    go: () => void
  ) => (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={handles.itemCsvMenuItem}
      onClick={() => pick(go)}
    >
      {icon}
      <span>{title}</span>
      <small>{hint}</small>
    </button>
  );

  return (
    <span className={handles.itemCsvSource} ref={rootRef}>
      <ItemButton
        icon={<DownloadIcon />}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        Importar
        <ChevronDownIcon aria-hidden="true" />
      </ItemButton>
      {open && (
        <div
          id={menuId}
          className={handles.itemCsvMenu}
          role="menu"
          aria-label="Importar"
          tabIndex={-1}
          onKeyDown={onKeyDown}
        >
          {item(
            <ForumIcon />,
            'Do fórum',
            'Lojas do Mercado, com o tópico atual',
            onForum
          )}
          <hr className={handles.itemCsvMenuSep} />
          {item(
            <SheetOneIcon />,
            'Um item da planilha',
            'A planilha inteira vira um item',
            onSingle
          )}
          {item(
            <SheetManyIcon />,
            'Vários itens da planilha',
            'Uma linha por item',
            onMany
          )}
          <hr className={handles.itemCsvMenuSep} />
          {item(
            <BbcodeIcon />,
            'De BBCode',
            'Post com tabela [table]',
            onBbcode
          )}
        </div>
      )}
    </span>
  );
};

export default Source;
