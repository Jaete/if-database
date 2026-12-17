'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IPendingGrant } from '@/lib/grantedTalents';
import type { IPlanGrant } from '@/lib/levelUp';
import { LOCKED_REASON_MIN } from '@/lib/pendingPicks';
import Modal from '@/components/Modal';
import LevelUpButton from '@/components/LevelUpButton';
import LevelUpChoice from '../LevelUpChoice';
import LevelUpPill from '../LevelUpPill';
import PendingGrantPickHandles from './handles';
import '@/styles/components/levelUp.scss';
import '@/styles/components/pendingPick.scss';

interface IProps {
  item: IPendingGrant;
  /** O plano do servidor (opções com a trava); `undefined` enquanto carrega. */
  plan: IPlanGrant | undefined;
  /** O plano não pôde ser carregado. */
  failed: boolean;
  /** Staff em edição: pode escolher opção travada, com motivo. */
  staff: boolean;
  /** `names` e o motivo de cada opção travada; devolve o erro, ou `null`. */
  onChoose: (
    names: string[],
    reasons: Record<string, string>
  ) => Promise<string | null>;
  onClose: () => void;
}

/**
 * Responde uma concessão de talento com escolha (`oneOf`) direto na ficha. A
 * opção com pré-requisito não cumprido fica desabilitada, com o motivo à vista
 * (nunca escondida, para a jogadora planejar); só a staff a escolhe, e então o
 * motivo é obrigatório. Um nome fora do catálogo escolhe-se pelo nome e mostra o
 * trecho do texto da origem. O servidor confere tudo de novo.
 */
const PendingGrantPick = ({
  item,
  plan,
  failed,
  staff,
  onChoose,
  onClose,
}: IProps) => {
  const handles = useCssHandles(PendingGrantPickHandles);
  const [picks, setPicks] = useState<string[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const need = plan?.need ?? item.count;
  const optionOf = (name: string) => plan?.options.find((o) => o.name === name);
  const lockedPicks = picks.filter((name) => optionOf(name)?.ok === false);
  const reasonsOk = lockedPicks.every(
    (name) => (reasons[name] ?? '').trim().length >= LOCKED_REASON_MIN
  );
  const ready = !!plan && picks.length === need && reasonsOk && !saving;

  const toggle = (name: string) =>
    setPicks((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );

  const confirm = async () => {
    setSaving(true);
    setError('');
    const failure = await onChoose(picks, reasons);
    setSaving(false);
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={item.grantedBy.label}
      eyebrow="Escolha pendente"
    >
      <div className={handles.pendingPickBody}>
        <p className={handles.pendingPickHint}>
          Escolha{' '}
          <b>
            {need} {need === 1 ? 'talento' : 'talentos'}
          </b>
          . {item.label}.
          {staff
            ? ' Como staff, você pode escolher uma opção travada, informando o motivo.'
            : ''}
        </p>

        {!plan && (
          <p className={handles.pendingPickHint}>
            {failed
              ? 'Não foi possível carregar as opções.'
              : 'Carregando as opções…'}
          </p>
        )}

        {plan && (
          <div
            className={handles.luChoices}
            role="group"
            aria-label={item.grantedBy.label}
          >
            {plan.options.map((o) => {
              const on = picks.includes(o.name);
              const full = picks.length >= need;
              return (
                <LevelUpChoice
                  key={o.name}
                  name={o.name}
                  description={
                    o.offCatalog
                      ? (item.excerpt ??
                        'Este talento ainda não está no catálogo.')
                      : o.description
                  }
                  selected={on}
                  locked={(!o.ok && !staff) || (!on && full)}
                  tags={
                    o.offCatalog ? (
                      <LevelUpPill>fora do catálogo</LevelUpPill>
                    ) : undefined
                  }
                  requirement={o.ok ? undefined : o.missing.join(', ')}
                  onHover={() => undefined}
                  onSelect={() => toggle(o.name)}
                />
              );
            })}
          </div>
        )}

        {lockedPicks.length > 0 && (
          <div className={handles.pendingPickReasons}>
            {lockedPicks.map((name) => (
              <label key={name} className={handles.luFreeLabel}>
                <span>{`Motivo de escolher ${name} sem cumprir o pré-requisito`}</span>
                <input
                  className={handles.luFreeInput}
                  value={reasons[name] ?? ''}
                  maxLength={200}
                  onChange={(e) =>
                    setReasons((prev) => ({ ...prev, [name]: e.target.value }))
                  }
                />
              </label>
            ))}
          </div>
        )}

        {error && (
          <p className={handles.pendingPickError} role="alert">
            {error}
          </p>
        )}

        <div className={handles.pendingPickActions}>
          <LevelUpButton variant="ghost" onClick={onClose}>
            Cancelar
          </LevelUpButton>
          <LevelUpButton variant="primary" disabled={!ready} onClick={confirm}>
            {staff ? 'Escolher (entra no rascunho)' : 'Confirmar escolha'}
          </LevelUpButton>
        </div>
      </div>
    </Modal>
  );
};

export default PendingGrantPick;
