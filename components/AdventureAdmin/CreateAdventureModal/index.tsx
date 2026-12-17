'use client';

import Link from 'next/link';
import { useId } from 'react';
import {
  adventureHref,
  type INarratorOption,
} from '@/lib/adventureAdminClient';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon, CheckIcon, FlagIcon } from '../../Icons';
import Modal from '../../Modal';
import NarratorPicker from '../../NarratorPicker';
import AdventureAdminHandles from '../handles';
import CreateAdventureModalHandles from './handles';
import { useCreateAdventure } from './useCreateAdventure';

interface IProps {
  onClose: () => void;
  narrators: INarratorOption[];
}

/** "Nova aventura": links a forum topic to a new adventure. Mount it to open. */
const CreateAdventureModal = ({ onClose, narrators }: IProps) => {
  const handles = useCssHandles(CreateAdventureModalHandles);
  const shared = useCssHandles(AdventureAdminHandles);
  const form = useCreateAdventure({ narrators });
  const baseId = useId();
  const topicId = `${baseId}-topic`;
  const topicMessageId = `${baseId}-topic-message`;
  const titleId = `${baseId}-title`;
  const narratorLabelId = `${baseId}-narrator`;
  const narratorMessageId = `${baseId}-narrator-message`;

  const { current } = form;
  const topicInvalid =
    form.topicError !== null ||
    current?.kind === 'duplicate' ||
    current?.kind === 'missing';

  const button = (variant: 'primary' | 'secondary') =>
    `${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, variant)}`;

  let topicMessage: React.ReactNode = null;
  if (form.topicError) {
    topicMessage = (
      <p className={handles.createAdventureError}>
        <AlertIcon />
        {form.topicError}
      </p>
    );
  } else if (current?.kind === 'duplicate') {
    const { existing } = current;
    topicMessage = (
      <p className={handles.createAdventureError}>
        <AlertIcon />
        <span>
          O tópico #{current.id} já tem aventura:{' '}
          <b>{existing.topicTitle || `Tópico #${existing.forumTopicId}`}</b>,
          narrada por {existing.narratorUsername}.{' '}
          <Link
            href={adventureHref(existing.forumTopicId)}
            prefetch={false}
            className={handles.createAdventureLink}
          >
            Abrir essa aventura
          </Link>
        </span>
      </p>
    );
  } else if (current?.kind === 'missing') {
    topicMessage = (
      <p className={handles.createAdventureError}>
        <AlertIcon />
        <span>
          Não encontrei o tópico #{current.id} no fórum. Confira o número ou o
          link.
        </span>
      </p>
    );
  } else if (form.checking) {
    topicMessage = (
      <p className={handles.createAdventureHelp}>
        <span className={handles.createAdventureSpinner} aria-hidden="true" />
        Buscando o título no fórum…
      </p>
    );
  } else if (current?.kind === 'found') {
    topicMessage = (
      <div className={handles.createAdventurePreview}>
        <FlagIcon />
        <span className={handles.createAdventurePreviewText}>
          <b>{current.title ?? `Tópico #${current.id}`}</b>
          <span>
            {current.title
              ? 'Título lido do fórum'
              : 'Tópico encontrado, mas não consegui ler o título: preencha abaixo ou deixe em branco.'}
          </span>
        </span>
        <em>#{current.id}</em>
      </div>
    );
  } else if (current?.kind === 'unreadable') {
    topicMessage = (
      <p className={handles.createAdventureHelp}>
        Tópico <b>#{current.id}</b>. Não consegui consultar o fórum agora;
        preencha o título abaixo ou deixe em branco.
      </p>
    );
  }

  const titlePlaceholder =
    current?.kind === 'found' && current.title
      ? current.title
      : form.topicId !== null
        ? `Vazio mostra “Tópico #${form.topicId}”`
        : 'Vazio usa o título do tópico';

  return (
    <Modal isOpen onClose={onClose} title="Nova aventura">
      <form
        className={handles.createAdventure}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.submit();
        }}
      >
        <p className={handles.createAdventureLead}>
          Liga um tópico do fórum a uma aventura. O tópico não é alterado.
        </p>

        <div className={handles.createAdventureField}>
          <label className={handles.createAdventureLabel} htmlFor={topicId}>
            Tópico do fórum
          </label>
          <input
            id={topicId}
            data-autofocus
            className={`${handles.createAdventureInput} ${applyModifiers(handles.createAdventureInput, 'mono')}${
              topicInvalid
                ? ` ${applyModifiers(handles.createAdventureInput, 'invalid')}`
                : ''
            }`}
            type="text"
            inputMode="url"
            placeholder="https://isekaifantasy.forumbrasil.net/t1242-…  ou  1242"
            autoComplete="off"
            value={form.topic}
            aria-invalid={topicInvalid || undefined}
            aria-describedby={topicMessageId}
            onChange={(event) => form.changeTopic(event.target.value)}
          />
          <div id={topicMessageId} aria-live="polite">
            {topicMessage}
          </div>
        </div>

        <div className={handles.createAdventureField}>
          <label className={handles.createAdventureLabel} htmlFor={titleId}>
            Título{' '}
            <span className={handles.createAdventureOptional}>(opcional)</span>
          </label>
          <input
            id={titleId}
            className={handles.createAdventureInput}
            type="text"
            maxLength={200}
            placeholder={titlePlaceholder}
            autoComplete="off"
            value={form.title}
            onChange={(event) => form.setTitle(event.target.value)}
          />
          <p className={handles.createAdventureHelp}>
            Só muda o nome aqui no app e no quadro do tópico. Vazio usa o título
            do fórum.
          </p>
        </div>

        <div className={handles.createAdventureField}>
          <span className={handles.createAdventureLabel} id={narratorLabelId}>
            Narrador
          </span>
          <NarratorPicker
            narrators={form.narrators}
            value={form.narrator}
            onChange={form.setNarrator}
            labelledBy={narratorLabelId}
            describedBy={narratorMessageId}
            invalid={form.narratorError}
          />
          <div id={narratorMessageId}>
            {form.narratorError ? (
              <p className={handles.createAdventureError}>
                <AlertIcon />
                Escolha quem vai narrar esta aventura.
              </p>
            ) : (
              <p className={handles.createAdventureHelp}>
                Narradores e administradores com conta do fórum ligada.
              </p>
            )}
          </div>
        </div>

        {form.serverError && (
          <div className={handles.createAdventureBanner} role="alert">
            <AlertIcon />
            <span>
              <b>Não foi possível criar.</b> {form.serverError}
            </span>
          </div>
        )}

        <div className={handles.createAdventureActions}>
          <button
            type="button"
            className={button('secondary')}
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className={button('primary')}
            disabled={form.submitting || form.blocked}
            aria-busy={form.submitting}
          >
            {form.submitting ? (
              <>
                <span
                  className={handles.createAdventureSpinner}
                  aria-hidden="true"
                />
                Criando…
              </>
            ) : (
              <>
                <CheckIcon />
                Criar aventura
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default CreateAdventureModal;
