'use client';

import { useEffect, useRef, type KeyboardEvent } from 'react';
import { medalTitleKey } from '@/lib/medal';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useMedalPicker } from './useMedalPicker';
import { CloseIcon } from '../Icons';
import ItemSearch from '../ItemSearch';
import MedalBadge from '../MedalBadge';
import MedalPickerHandles from './handles';
import '@/styles/components/medalPicker.scss';

interface IProps {
  forumUserId: number;
  forumOrigin: string;
}

/**
 * "Conceder medalha" inside the forum's box (popover or bottom sheet). The box
 * is the forum's; this fills the iframe.
 */
const MedalPicker = ({ forumUserId, forumOrigin }: IProps) => {
  const handles = useCssHandles(MedalPickerHandles);
  const p = useMedalPicker(forumUserId, forumOrigin);
  const root = useRef<HTMLDivElement>(null);
  const medals = p.data?.medals ?? [];
  const owned = new Set(p.data?.owned ?? []);
  const q = medalTitleKey(p.filter);
  const shown = medals.filter((m) => medalTitleKey(m.title).includes(q));
  const free = shown.filter((m) => !owned.has(m.id));
  const had = shown.filter((m) => owned.has(m.id));
  const failed = medals.find((m) => m.id === p.failedId);
  const name = p.data?.account.name;

  // The search takes the focus, except on touch: no keyboard popping up.
  useEffect(() => {
    if (p.phase !== 'ready') return;
    const input = root.current?.querySelector('input');
    if (input && !window.matchMedia('(pointer: coarse)').matches) input.focus();
    else root.current?.focus();
  }, [p.phase, p.removed]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const stops = [
      ...(root.current?.querySelectorAll<HTMLElement>('input, ul button') ??
        []),
    ];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    event.preventDefault();
    stops[
      Math.max(
        0,
        Math.min(stops.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1))
      )
    ]?.focus();
  };

  const message = (text: string, retry?: boolean) => (
    <div
      className={handles.medalPickerMessage}
      role={retry ? 'alert' : 'status'}
    >
      {text}
      {retry && (
        <button
          type="button"
          className={handles.medalPickerAction}
          onClick={p.retry}
        >
          Tentar de novo
        </button>
      )}
    </div>
  );

  const row = (icon: string, title: string, note: string) => (
    <>
      <span className={handles.medalPickerThumb}>
        <MedalBadge icon={icon} />
      </span>
      <span className={handles.medalPickerName}>{title}</span>
      <small className={handles.medalPickerNote}>{note}</small>
    </>
  );

  return (
    <div
      ref={root}
      className={handles.medalPicker}
      role="dialog"
      aria-labelledby="medal-picker-title"
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <header className={handles.medalPickerHead}>
        <div>
          <h1 id="medal-picker-title" className={handles.medalPickerTitle}>
            Conceder medalha
          </h1>
          {name && <p className={handles.medalPickerSub}>a {name}</p>}
        </div>
        <button
          type="button"
          className={handles.medalPickerClose}
          aria-label="Fechar"
          onClick={p.close}
        >
          <CloseIcon />
        </button>
      </header>

      {p.phase === 'ready' && medals.length > 0 && (
        <div className={handles.medalPickerSearch}>
          <ItemSearch
            label="Buscar medalha"
            placeholder="Buscar medalha"
            value={p.filter}
            onChange={p.setFilter}
          />
        </div>
      )}

      <div
        className={handles.medalPickerBody}
        aria-busy={p.busyId ? true : undefined}
      >
        {p.phase === 'loading' && (
          <>
            {message('Carregando medalhas…')}
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={handles.medalPickerWait}
                aria-hidden="true"
              />
            ))}
          </>
        )}
        {p.phase === 'error' &&
          message('Não foi possível carregar as medalhas.', true)}
        {p.phase === 'anonymous' &&
          message('Não foi possível identificar você pelo fórum.', true)}
        {p.phase === 'denied' &&
          message('Só narradores e admins concedem medalhas.')}

        {p.phase === 'ready' && (
          <>
            {failed && (
              <div className={handles.medalPickerFailure} role="alert">
                Não foi possível conceder “{failed.title}”.
                <button
                  type="button"
                  className={handles.medalPickerAction}
                  autoFocus
                  onClick={() => void p.grant(failed.id)}
                >
                  Tentar de novo
                </button>
              </div>
            )}
            {p.removed !== null && (
              <div className={handles.medalPickerFailure} role="alert">
                A medalha “{p.removed}” foi excluída e não pode mais ser
                concedida.
              </div>
            )}
            {medals.length === 0 ? (
              <div className={handles.medalPickerMessage}>
                Nenhuma medalha foi criada ainda.
                <a
                  className={handles.medalPickerAction}
                  href="/cms/medalhas"
                  target="_blank"
                  rel="noopener"
                >
                  Criar a primeira medalha
                </a>
              </div>
            ) : (
              <>
                {medals.every((m) => owned.has(m.id)) &&
                  message(`${name} já tem todas as medalhas.`)}
                {shown.length === 0 ? (
                  message(`Nenhuma medalha com “${p.filter}”.`)
                ) : (
                  <ul className={handles.medalPickerList}>
                    {free.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          className={handles.medalPickerRow}
                          onClick={() => void p.grant(m.id)}
                        >
                          {row(
                            m.icon,
                            m.title,
                            p.busyId === m.id ? 'Concedendo…' : ''
                          )}
                        </button>
                      </li>
                    ))}
                    {had.map((m) => (
                      <li
                        key={m.id}
                        className={`${handles.medalPickerRow} ${applyModifiers(handles.medalPickerRow, 'owned')}`}
                      >
                        {row(m.icon, m.title, 'Já tem')}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default MedalPicker;
