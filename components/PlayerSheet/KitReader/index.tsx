'use client';

import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { IKitSheetEntry } from '@/lib/classRules/sheetView';
import { NO_ACTIVATION } from '@/lib/classView/usage';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { CloseIcon, LockIcon } from '../../Icons';
import ActivationLabel, { ActivationWatch } from '../../ActivationLabel';
import ClassDescription from '../../ClassDescription';
import PowerUsage from '../../PowerUsage';
import { PanelHiddenContext } from '../PanelHiddenContext';
import KitReaderHandles from './handles';

export interface IKitRow {
  key: string;
  level: number;
  name: string;
  lead?: string;
  cost?: string;
  tag?: string;
  /** Lit level mark: the sheet has it and can use it. */
  has?: boolean;
  /** Muted name: empty slot or unusable ability. */
  off?: boolean;
  /** The lead explains a problem. */
  warn?: boolean;
  /** What opens on the side; without it the row is not clickable. */
  entry?: IKitSheetEntry;
  note?: string;
  /** Button beside the row (choose, swap). */
  action?: ReactNode;
}

interface IProps {
  rows: IKitRow[];
  label: string;
  /** Under the list: what is still to come. */
  children?: ReactNode;
}

/** List on the left, the open ability on the right (in its place when narrow). */
const KitReader = ({ rows, label, children }: IProps) => {
  const handles = useCssHandles(KitReaderHandles);
  const [openKey, setOpenKey] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Out of sight, an open reading would still hold the host's Escape and X.
  const hidden = useContext(PanelHiddenContext);
  if (hidden && openKey) setOpenKey('');
  // An unpublished class gives names only: nothing to open.
  const readable = (row: IKitRow) => row.entry?.description !== undefined;
  const open = rows.find((row) => row.key === openKey && readable(row));
  const entry = open?.entry;
  const isOpen = !!entry;

  const close = () => {
    const key = openKey;
    setOpenKey('');
    // The list may be hidden until the next paint (narrow panel).
    requestAnimationFrame(() =>
      listRef.current
        ?.querySelector<HTMLElement>(`[data-key="${key}"]`)
        ?.focus()
    );
  };

  // Escape closes the reading wherever the focus is. Capture on the document:
  // ahead of the panel's "back to menu" and of the embed bridge.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // A modal or layer on top keeps its own Escape.
      if (
        document.querySelector(
          '.modal--open, [data-inner-open]:not([data-kit-reading])'
        )
      )
        return;
      const target = event.target as HTMLElement;
      if (target.closest?.('input, textarea, select, [contenteditable]'))
        return;
      // With two readings open, the focused one goes first.
      const other = target.closest?.('[data-kit-open]');
      if (other && other !== rootRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      setOpenKey('');
      requestAnimationFrame(() =>
        listRef.current
          ?.querySelector<HTMLElement>(`[data-key="${openKey}"]`)
          ?.focus()
      );
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, openKey]);

  const facts = [
    ['Requisito', entry?.requirements],
    ['CD', entry?.dc],
  ].filter((f): f is [string, string] => !!f[1]);

  return (
    <div
      ref={rootRef}
      className={`${handles.kitRead}${
        entry ? ` ${applyModifiers(handles.kitRead, 'open')}` : ''
      }`}
      data-kit-open={entry ? true : undefined}
    >
      <div ref={listRef} className={handles.kitReadList} data-listnav>
        <ul className={handles.kitRows} aria-label={label}>
          {rows.map((row) => (
            <li key={row.key} className={handles.kitRow}>
              <button
                type="button"
                className={handles.kitRowBtn}
                data-opt={readable(row) ? true : undefined}
                data-key={row.key}
                data-off={row.off || undefined}
                aria-current={row.key === open?.key ? 'true' : undefined}
                disabled={!readable(row)}
                onClick={() => setOpenKey(row.key === openKey ? '' : row.key)}
              >
                <span
                  className={`${handles.kitRowLevel}${
                    row.has
                      ? ` ${applyModifiers(handles.kitRowLevel, 'has')}`
                      : ''
                  }`}
                >
                  <span aria-hidden="true">{row.level}</span>
                  <span className={handles.kitRowSr}>Nível {row.level}. </span>
                </span>
                <span className={handles.kitRowText}>
                  <b className={handles.kitRowName}>{row.name}</b>
                  {row.tag && <em className={handles.kitRowTag}>{row.tag}</em>}
                  {row.entry?.usage && !row.warn && (
                    <span className={handles.kitRowWatch}>
                      <ActivationWatch usage={row.entry.usage} />
                    </span>
                  )}
                  {row.lead && (
                    <span
                      className={`${handles.kitRowLead}${
                        row.warn
                          ? ` ${applyModifiers(handles.kitRowLead, 'warn')}`
                          : ''
                      }`}
                    >
                      {row.lead}
                    </span>
                  )}
                </span>
                {(row.cost || row.entry?.usage) && (
                  <span className={handles.kitRowUse}>
                    {row.entry?.usage && (
                      <ActivationLabel
                        usage={row.entry.usage}
                        emptyText={NO_ACTIVATION}
                      />
                    )}
                    {row.cost && (
                      <span className={handles.kitRowCost}>{row.cost}</span>
                    )}
                  </span>
                )}
              </button>
              {row.action && (
                <span className={handles.kitRowAct}>{row.action}</span>
              )}
            </li>
          ))}
        </ul>
        {children && <div className={handles.kitNext}>{children}</div>}
      </div>

      {open && entry && (
        <article
          key={open.key}
          className={handles.kitDetail}
          aria-label={`Leitura: ${entry.name}`}
          // The embed bridge: with the reading open, Escape stays here.
          data-inner-open
          data-kit-reading
        >
          <button
            type="button"
            className={handles.kitDetailClose}
            onClick={close}
            aria-label="Fechar leitura"
          >
            <CloseIcon />
          </button>
          <h3 className={handles.kitDetailTitle}>{entry.name}</h3>
          <PowerUsage
            usage={entry.usage ?? {}}
            extra={facts}
            showNone={!!entry.usage}
            openPower={(powerId) => {
              // Only the abilities of this same list can be opened from here.
              const other = rows.find((r) => r.entry?.key === powerId);
              return other && readable(other)
                ? () => setOpenKey(other.key)
                : undefined;
            }}
          />
          <ClassDescription
            text={entry.description || 'Sem descrição registrada.'}
            tables={entry.tables?.map((t) => ({
              headers: t.head,
              rows: t.rows,
            }))}
          />
          {[entry.unusable, entry.waiting, open.note].map(
            (text) =>
              text && (
                <p key={text} className={handles.kitUnusable}>
                  <LockIcon />
                  <span>{text}</span>
                </p>
              )
          )}
        </article>
      )}
    </div>
  );
};

export default KitReader;
