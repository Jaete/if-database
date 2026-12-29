'use client';

import { useState, type FormEvent } from 'react';
import type { IPlayerSummonView } from '@/db/playerSummons/playerSummon';
import type IPlayer from '@/db/players/player';
import type {
  ISummonForm,
  ISummonView,
  TFormStage,
  TFormVariant,
  TUse,
} from '@/db/summons/summon';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { hiddenFormIds, visibleFormId } from '@/lib/summon/tree';
import ConfirmModalHandles from '@/components/ConfirmModal/handles';
import InlineNotice from '@/components/InlineNotice';
import Modal from '@/components/Modal';
import PromptModalHandles from '@/components/PromptModal/handles';
import EyeOffIcon from '@/components/Icons/EyeOffIcon';
import LockIcon from '@/components/Icons/LockIcon';
import { originMismatch } from '../origin';
import type { ILinkChanges } from '../usePlayerSummons';
import { useTopEscape } from '../useTopEscape';
import { useSpecies } from './useSpecies';
import LinkDialogHandles from './handles';
import '@/styles/components/confirmModal.scss';
import '@/styles/components/promptModal.scss';

export type TLinkDialogKind = 'link' | 'edit' | 'unlink';

interface IProps {
  kind: TLinkDialogKind;
  /** The category of the link: which catalog, and which fields. */
  use: TUse;
  /** Absent only when linking. */
  link?: IPlayerSummonView;
  player: IPlayer;
  onClose: () => void;
  /** Rejects with the message to show; the dialog stays open. */
  onConfirm: (changes: ILinkChanges) => Promise<void>;
}

const STAGES: Record<TFormStage, string> = {
  baby: 'bebê',
  adolescent: 'adolescente',
  adult: 'adulto',
};

const VARIANTS: Record<TFormVariant, string> = {
  mutation: 'mutação',
  alternative: 'forma alternativa',
};

const optionText = (form: ISummonForm, hidden: boolean) => {
  const facts = [
    form.variant ? VARIANTS[form.variant] : form.stage && STAGES[form.stage],
    form.level && `nível ${form.level}`,
    hidden && 'oculta',
  ].filter(Boolean);
  return facts.length ? `${form.name} (${facts.join(', ')})` : form.name;
};

const LinkDialog = ({
  kind,
  use,
  link,
  player,
  onClose,
  onConfirm,
}: IProps) => {
  const handles = useCssHandles(LinkDialogHandles);
  const prompt = useCssHandles(PromptModalHandles);
  const confirm = useCssHandles(ConfirmModalHandles);
  const animal = use === 'animal';
  const { species, failed, retry } = useSpecies(use, kind === 'link');
  const [summonId, setSummonId] = useState('');
  const [formId, setFormId] = useState(link?.formId ?? '');
  const [values, setValues] = useState({
    name: link?.name ?? '',
    caretaker: link?.caretaker ?? '',
    training: link?.training ?? '',
    raising: link?.raising ?? '',
    notes: link?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const summon: ISummonView | undefined =
    link?.summon ?? species?.find((s) => s._id === summonId);
  const playerName = player.name || 'esta ficha';
  const who = link?.name || summon?.name;
  const title = {
    link: `Vincular ${animal ? 'animal' : 'invocação'} a ${playerName}`,
    edit: `Vínculo de ${who}`,
    unlink: `Desvincular ${who}?`,
  }[kind];

  const chosen = summon?.forms.find((f) => f.id === formId);
  const hidden = hiddenFormIds(summon?.forms ?? []);
  // What the player reads in place of a hidden form.
  const seen =
    summon && chosen && hidden.has(chosen.id)
      ? summon.forms.find(
          (f) => f.id === visibleFormId(summon.forms, chosen.id)
        )
      : undefined;
  const warning =
    kind === 'link' && !animal && summon ? originMismatch(player, summon) : '';
  const lateForm =
    !warning &&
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

  const missing = !chosen;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (missing) return;
    const data: ILinkChanges = {
      formId,
      name: values.name.trim(),
      ...(animal
        ? {
            caretaker: values.caretaker.trim(),
            training: values.training.trim(),
            raising: values.raising.trim(),
            notes: values.notes.trim(),
          }
        : {}),
    };
    run(kind === 'link' ? { summonId, category: use, ...data } : data);
  };

  const field = (
    key: keyof typeof values,
    label: string,
    {
      max,
      area,
      hint,
      placeholder,
      autofocus,
    }: {
      max: number;
      area?: boolean;
      hint?: string;
      placeholder?: string;
      autofocus?: boolean;
    }
  ) => {
    const Control = area ? 'textarea' : 'input';
    return (
      <div className={handles.playerSummonField}>
        <label className={prompt.promptLabel}>
          {label}
          <Control
            className={prompt.promptInput}
            value={values[key]}
            maxLength={max}
            rows={area ? 2 : undefined}
            placeholder={placeholder}
            onChange={(e) =>
              setValues((all) => ({ ...all, [key]: e.target.value }))
            }
            data-autofocus={autofocus || undefined}
          />
        </label>
        {hint && <p className={handles.playerSummonHint}>{hint}</p>}
      </div>
    );
  };

  const failure = error && <InlineNotice tone="error">{error}</InlineNotice>;

  if (kind === 'unlink') {
    return (
      <Modal isOpen onClose={close} title={title}>
        <div className={confirm.body}>
          <p className={confirm.message}>
            {playerName} perde este vínculo, com o nome, a forma
            {animal ? ', o treinamento e as observações' : ''}. A espécie{' '}
            {summon?.name} continua no catálogo.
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

        {field('name', 'Nome próprio', {
          max: 60,
          placeholder: summon?.name,
          hint: 'Em branco, aparece o nome da espécie.',
          autofocus: kind === 'edit',
        })}

        {summon && (summon.forms.length > 1 || !chosen) && (
          <label className={prompt.promptLabel}>
            Forma
            <select
              className={prompt.promptInput}
              value={chosen ? formId : ''}
              onChange={(e) => setFormId(e.target.value)}
            >
              {!chosen && <option value="">Escolha a forma</option>}
              {summon.forms.map((form) => (
                <option key={form.id} value={form.id}>
                  {optionText(form, hidden.has(form.id))}
                </option>
              ))}
            </select>
          </label>
        )}
        {seen && (
          <div className={handles.playerSummonSees} role="status">
            <EyeOffIcon />
            <p>
              <b>O jogador vê: {seen.name}.</b> {chosen?.name} está oculta. O
              jogador só vê a forma real quando ela for revelada.
            </p>
          </div>
        )}

        {animal && (
          <>
            <fieldset className={handles.playerSummonSet}>
              <legend>O jogador também lê</legend>
              {field('caretaker', 'Responsável', {
                max: 120,
                hint: `O dono é ${playerName}. Preencha se quem cuida é outra pessoa: NPC, cidadão, fazenda.`,
              })}
              {field('training', 'Progressão e treinamento', {
                max: 1000,
                area: true,
              })}
              {field('raising', 'Observações sobre a criação', {
                max: 1000,
                area: true,
              })}
            </fieldset>
            <fieldset
              className={`${handles.playerSummonSet} ${applyModifiers(handles.playerSummonSet, 'staff')}`}
            >
              <legend>
                <LockIcon />
                Só a staff lê
              </legend>
              {field('notes', 'Notas', { max: 1000, area: true })}
            </fieldset>
          </>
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
            {busy
              ? 'Salvando...'
              : kind === 'link'
                ? 'Vincular'
                : 'Salvar vínculo'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default LinkDialog;
