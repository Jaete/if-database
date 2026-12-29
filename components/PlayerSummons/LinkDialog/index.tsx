'use client';

import { useId, useState, type FormEvent } from 'react';
import type { IPlayerSummonView } from '@/db/playerSummons/playerSummon';
import type IPlayer from '@/db/players/player';
import type { ISummonView } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import { effectiveForm } from '@/lib/summon/resolve';
import ConfirmModalHandles from '@/components/ConfirmModal/handles';
import InlineNotice from '@/components/InlineNotice';
import Modal from '@/components/Modal';
import PromptModalHandles from '@/components/PromptModal/handles';
import SummonPortraitIcon from '@/components/Icons/SummonPortraitIcon';
import { originMismatch } from '../origin';
import type { ILinkChanges } from '../usePlayerSummons';
import { useTopEscape } from '../useTopEscape';
import { useSpecies } from './useSpecies';
import LinkDialogHandles from './handles';
import '@/styles/components/confirmModal.scss';
import '@/styles/components/promptModal.scss';

export type TLinkDialogKind = 'link' | 'rename' | 'form' | 'unlink';

interface IProps {
  kind: TLinkDialogKind;
  /** Absent only when linking. */
  link?: IPlayerSummonView;
  player: IPlayer;
  onClose: () => void;
  /** Rejects with the message to show; the dialog stays open. */
  onConfirm: (changes: ILinkChanges) => Promise<void>;
}

const CONFIRM: Record<Exclude<TLinkDialogKind, 'unlink'>, string> = {
  link: 'Vincular',
  rename: 'Salvar nome',
  form: 'Usar esta forma',
};

const LinkDialog = ({ kind, link, player, onClose, onConfirm }: IProps) => {
  const handles = useCssHandles(LinkDialogHandles);
  const prompt = useCssHandles(PromptModalHandles);
  const confirm = useCssHandles(ConfirmModalHandles);
  const radioName = useId();
  const { species, failed, retry } = useSpecies(kind === 'link');
  const [summonId, setSummonId] = useState('');
  const [name, setName] = useState(link?.name ?? '');
  const [formId, setFormId] = useState(link?.formId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const summon: ISummonView | undefined =
    link?.summon ?? species?.find((s) => s._id === summonId);
  const playerName = player.name || 'esta ficha';
  const who = link?.name || summon?.name;
  const title = {
    link: `Vincular a ${playerName}`,
    rename: `Renomear ${who}`,
    form: `Forma de ${who}`,
    unlink: `Desvincular ${who}?`,
  }[kind];

  const chosen = summon?.forms.find((f) => f.id === formId);
  const warning =
    kind === 'link' && summon ? originMismatch(player, summon) : '';
  const lateForm =
    !warning &&
    (kind === 'link' || kind === 'form') &&
    !!chosen?.level &&
    !!player.level &&
    chosen.level > player.level;

  const close = () => {
    if (!busy) onClose();
  };
  useTopEscape(close);

  const run = async (changes: ILinkChanges) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm(changes);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Não foi possível salvar.'
      );
      setBusy(false);
    }
  };

  const missing = (kind === 'link' && !summon) || (kind === 'form' && !chosen);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (missing) return;
    if (kind === 'link') {
      run({ summonId, formId, name: name.trim() });
    } else if (kind === 'rename') {
      run({ name: name.trim() });
    } else {
      run({ formId });
    }
  };

  const failure = error && <InlineNotice tone="error">{error}</InlineNotice>;

  if (kind === 'unlink') {
    return (
      <Modal isOpen onClose={close} title={title}>
        <div className={confirm.body}>
          <p className={confirm.message}>
            {playerName} perde este vínculo, com o nome e a forma dele. A
            espécie {summon?.name} continua no catálogo.
          </p>
          {failure}
          <div className={confirm.actions}>
            <button
              type="button"
              className={confirm.cancelButton}
              onClick={close}
              data-autofocus
            >
              Cancelar
            </button>
            <button
              type="button"
              className={confirm.confirmButton}
              aria-disabled={busy}
              onClick={() => run({})}
            >
              {busy ? 'Salvando...' : 'Desvincular'}
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal isOpen onClose={close} title={title}>
      <form
        className={`${prompt.promptBody} ${handles.playerSummonDialog}`}
        onSubmit={submit}
      >
        {kind === 'link' && failed && (
          <>
            <InlineNotice tone="error">
              Não foi possível carregar as espécies.
            </InlineNotice>
            <button
              type="button"
              className={prompt.promptCancel}
              onClick={retry}
            >
              Tentar de novo
            </button>
          </>
        )}
        {kind === 'link' && !failed && (
          <label className={prompt.promptLabel}>
            Espécie
            <select
              className={prompt.promptInput}
              value={summonId}
              aria-busy={!species}
              data-autofocus
              onChange={(e) => {
                setSummonId(e.target.value);
                setFormId(
                  species?.find((s) => s._id === e.target.value)?.forms[0].id ??
                    ''
                );
              }}
            >
              <option value="">
                {!species
                  ? 'Carregando espécies...'
                  : species.length
                    ? 'Escolha a espécie'
                    : 'Nenhuma espécie cadastrada'}
              </option>
              {species?.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                  {s.status === 'draft' ? ' (rascunho)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}

        {kind !== 'form' && (
          <div className={handles.playerSummonField}>
            <label className={prompt.promptLabel}>
              Nome próprio
              <input
                className={prompt.promptInput}
                value={name}
                maxLength={60}
                placeholder={summon?.name ?? ''}
                onChange={(e) => setName(e.target.value)}
                {...(kind === 'rename' ? { 'data-autofocus': true } : {})}
              />
            </label>
            <p className={handles.playerSummonHint}>
              {summon
                ? `Vale só para ${playerName}. A espécie continua se chamando ${summon.name}. Em branco, aparece o nome da espécie.`
                : 'Opcional. Em branco, aparece o nome da espécie.'}
            </p>
          </div>
        )}

        {summon &&
          kind !== 'rename' &&
          (summon.forms.length > 1 || !chosen) && (
            <div
              className={handles.playerSummonPicks}
              role="radiogroup"
              aria-label="Forma"
            >
              {summon.forms.map((form, i) => {
                const image = effectiveForm(summon, form.id)?.image;
                return (
                  <label key={form.id} className={handles.playerSummonPick}>
                    <input
                      type="radio"
                      name={radioName}
                      checked={formId === form.id}
                      onChange={() => setFormId(form.id)}
                      {...(kind === 'form' &&
                      (chosen ? formId === form.id : i === 0)
                        ? { 'data-autofocus': true }
                        : {})}
                    />
                    <span className={handles.playerSummonThumb}>
                      {image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={image} alt="" />
                      ) : (
                        <SummonPortraitIcon />
                      )}
                    </span>
                    <span>
                      {form.name}
                      {form.level && <small>Nível {form.level}</small>}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

        {kind === 'form' && (
          <p className={handles.playerSummonHint}>
            {who} continua a mesma, com o mesmo nome. Mudam a imagem e os
            números.
          </p>
        )}
        {warning && (
          <div className={handles.playerSummonWarn}>
            <InlineNotice tone="info">
              {warning} Você pode vincular mesmo assim.
            </InlineNotice>
          </div>
        )}
        {lateForm && (
          <div className={handles.playerSummonWarn}>
            <InlineNotice tone="info">
              Esta forma é do nível {chosen?.level}; {playerName} está no{' '}
              {player.level}. Você pode escolher mesmo assim.
            </InlineNotice>
          </div>
        )}
        {failure}

        <div className={prompt.promptActions}>
          <button type="button" className={prompt.promptCancel} onClick={close}>
            Cancelar
          </button>
          <button
            type="submit"
            className={prompt.promptConfirm}
            disabled={missing}
            aria-disabled={busy || missing}
          >
            {busy ? 'Salvando...' : CONFIRM[kind]}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default LinkDialog;
