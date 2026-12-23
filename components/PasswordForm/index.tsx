'use client';

import { useId, useState, type FormEvent } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { PASSWORD_NOTICE } from '@/lib/vaultScreen';
import InlineNotice from '../InlineNotice';
import { buttonClass } from '../VaultButton';
import PasswordFormHandles from './handles';
import '@/styles/components/passwordForm.scss';

interface IProps {
  submitLabel: string;
  busy: boolean;
  /** Also asks for the forum name (account B). */
  withUsername?: boolean;
  /** The password will be stored: the notice comes before the button. */
  saves?: boolean;
  passwordLabel?: string;
  onSubmit: (values: { username: string; password: string }) => void;
  onCancel?: () => void;
}

const PasswordForm = ({
  submitLabel,
  busy,
  withUsername = false,
  saves = false,
  passwordLabel = 'Senha do fórum',
  onSubmit,
  onCancel,
}: IProps) => {
  const handles = useCssHandles(PasswordFormHandles);
  const id = useId();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit({ username, password });
    setPassword('');
  };

  return (
    <form className={handles.pfForm} onSubmit={submit}>
      {saves && (
        <div className={handles.pfNotice}>
          <InlineNotice tone="info">{PASSWORD_NOTICE}</InlineNotice>
        </div>
      )}
      {withUsername && (
        <label className={handles.pfField} htmlFor={`${id}-user`}>
          Nome da conta no fórum
          <input
            id={`${id}-user`}
            className={handles.pfInput}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            maxLength={64}
            autoComplete="off"
            autoCapitalize="none"
            required
          />
        </label>
      )}
      <label className={handles.pfField} htmlFor={`${id}-pass`}>
        {passwordLabel}
        <input
          id={`${id}-pass`}
          className={handles.pfInput}
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          maxLength={128}
          autoComplete="off"
          required
        />
      </label>
      <div className={handles.pfActions}>
        <button
          type="submit"
          className={buttonClass('primary')}
          disabled={busy}
        >
          {busy ? 'Aguarde…' : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            className={buttonClass('ghost')}
            onClick={onCancel}
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
};

export default PasswordForm;
