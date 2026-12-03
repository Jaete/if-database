'use client';

import { useId, useState, type FormEvent } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { checkEditorName } from '../editorsLogic';
import { formatWhen } from '../format';
import ConfirmModal from '../../ConfirmModal';
import FieldFrameHandles from '../../FieldFrame/handles';
import {
  AlertIcon,
  ArrowLeftIcon,
  CheckIcon,
  InfoIcon,
  LockIcon,
  PlusIcon,
  UsersIcon,
} from '../../Icons';
import PageState from '../../PageState';
import Skeleton, { SkeletonStatus } from '../../Skeleton';
import PortalEditorHandles from '../handles';
import EditorsHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
}

type Tone = 'neutral' | 'warn' | 'bad' | 'ok';

const initialOf = (name: string) => name.charAt(0).toUpperCase() || '?';

/** Editores (só donos): quem pode editar, adicionar por nome e remover. */
const Editors = ({ editor }: IProps) => {
  const handles = useCssHandles(EditorsHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const frame = useCssHandles(FieldFrameHandles);
  const inputId = useId();
  const messageId = useId();
  const [value, setValue] = useState('');
  const [result, setResult] = useState<{ tone: Tone; text: string } | null>(
    null
  );
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const { status, owners, editors, retry } = editor.editors;

  const button = (variant: 'primary' | 'secondary' | 'danger', sm = false) =>
    `${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, variant)}${
      sm ? ` ${applyModifiers(shared.portalEditorButton, 'sm')}` : ''
    }`;

  if (!editor.isOwner) {
    return (
      <PageState
        icon={<LockIcon />}
        title="Esta área é só dos donos"
        text="Quem pode editar o portal é decidido pelos donos. Se acha que deveria ter acesso, fale com eles."
      >
        <button
          type="button"
          className={button('secondary')}
          onClick={() => editor.selectScreen('topo')}
        >
          <ArrowLeftIcon />
          Voltar ao editor
        </button>
      </PageState>
    );
  }

  if (status === 'loading') {
    return (
      <div aria-busy="true">
        <SkeletonStatus>Carregando os editores…</SkeletonStatus>
        <div className={handles.portalEditorPeople}>
          {[0, 1, 2].map((index) => (
            <div key={index} className={handles.portalEditorPerson}>
              <span className={handles.portalEditorPersonAvatar} />
              <span>
                <b className={handles.portalEditorPersonName}>
                  <Skeleton>Nome de usuário</Skeleton>
                </b>
                <span className={handles.portalEditorPersonMeta}>
                  <Skeleton>Adicionado por alguém em 00/00/0000</Skeleton>
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <PageState
        icon={<AlertIcon />}
        tone="error"
        title="Não foi possível carregar os editores"
        text="Confira a conexão e tente de novo."
      >
        <button type="button" className={button('secondary')} onClick={retry}>
          Tentar de novo
        </button>
      </PageState>
    );
  }

  const check = checkEditorName(
    value,
    owners,
    editors.map((row) => row.username)
  );
  const live: { tone: Tone; text: string } | null =
    check.problem === 'owner'
      ? {
          tone: 'warn',
          text: `${check.username} já é dono do portal e sempre pode editar.`,
        }
      : check.problem === 'duplicate'
        ? { tone: 'warn', text: `${check.username} já pode editar o portal.` }
        : null;
  const shown = live ??
    result ?? {
      tone: 'neutral' as const,
      text: 'Nome de usuário do app, como aparece no login.',
    };
  const canAdd = check.problem === null && !adding;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canAdd) return;
    setAdding(true);
    const change = await editor.editors.add(check.username);
    setAdding(false);
    if (change.ok) {
      setValue('');
      setResult({
        tone: 'ok',
        text: `${check.username} agora pode editar o portal.`,
      });
    } else {
      setResult({ tone: 'bad', text: change.message });
    }
  };

  const remove = async (username: string) => {
    const change = await editor.editors.remove(username);
    setResult(
      change.ok
        ? {
            tone: 'neutral',
            text: `${username} não pode mais editar o portal.`,
          }
        : { tone: 'bad', text: change.message }
    );
  };

  const MessageIcon =
    shown.tone === 'ok'
      ? CheckIcon
      : shown.tone === 'neutral'
        ? InfoIcon
        : AlertIcon;

  return (
    <>
      <form className={handles.portalEditorAdd} onSubmit={submit} noValidate>
        <label className={frame.fieldFrameLabel} htmlFor={inputId}>
          Adicionar editor
        </label>
        <div className={handles.portalEditorAddRow}>
          <input
            id={inputId}
            className={frame.fieldFrameInput}
            type="text"
            value={value}
            placeholder="nome de usuário"
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
            aria-describedby={messageId}
            aria-invalid={shown.tone === 'bad' || shown.tone === 'warn'}
            onChange={(event) => {
              setValue(event.target.value);
              setResult(null);
            }}
          />
          <button
            type="submit"
            className={button('primary')}
            disabled={!canAdd}
          >
            <PlusIcon />
            {adding ? 'Adicionando…' : 'Adicionar'}
          </button>
        </div>
        <p
          id={messageId}
          className={`${handles.portalEditorAddMessage} ${applyModifiers(
            handles.portalEditorAddMessage,
            shown.tone
          )}`}
          aria-live="polite"
        >
          <MessageIcon />
          {shown.text}
        </p>
      </form>

      <ul className={handles.portalEditorPeople} aria-label="Quem pode editar">
        {owners.map((name) => (
          <li key={name} className={handles.portalEditorPerson}>
            <span className={handles.portalEditorPersonAvatar}>
              {initialOf(name)}
            </span>
            <span>
              <b className={handles.portalEditorPersonName}>{name}</b>
              <span className={handles.portalEditorPersonMeta}>
                Dono · sempre pode editar
              </span>
            </span>
            <span
              className={`${shared.portalEditorPill} ${applyModifiers(shared.portalEditorPill, 'owner')}`}
            >
              <LockIcon />
              fixo
            </span>
          </li>
        ))}
        {editors.map((row) => (
          <li key={row.username} className={handles.portalEditorPerson}>
            <span className={handles.portalEditorPersonAvatar}>
              {initialOf(row.username)}
            </span>
            <span>
              <b className={handles.portalEditorPersonName}>{row.username}</b>
              <span className={handles.portalEditorPersonMeta}>
                Adicionado por {row.addedBy} em {formatWhen(row.addedAt)}
              </span>
            </span>
            <button
              type="button"
              className={button('danger', true)}
              aria-label={`Remover ${row.username}`}
              onClick={() => setRemoving(row.username)}
            >
              Remover
            </button>
          </li>
        ))}
      </ul>
      {editors.length === 0 && (
        <p className={shared.portalEditorNote}>
          <UsersIcon />
          Ninguém além dos donos pode editar por enquanto.
        </p>
      )}

      {removing && (
        <ConfirmModal
          isOpen
          onClose={() => setRemoving(null)}
          onConfirm={() => void remove(removing)}
          title={`Remover ${removing}?`}
          message={`${removing} deixa de poder salvar rascunhos, publicar e restaurar o histórico. Os rascunhos que já salvou continuam no portal.`}
          confirmLabel="Remover editor"
          variant="danger"
        />
      )}
    </>
  );
};

export default Editors;
