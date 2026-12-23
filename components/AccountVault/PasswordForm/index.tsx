'use client';

import { useId, useState, type FormEvent } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { PASSWORD_NOTICE } from '@/lib/vaultScreen';
import InlineNotice from '../../InlineNotice';
import { buttonClass } from '../button';
import PasswordFormHandles from './handles';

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
    <form className={handles.cvForm} onSubmit={submit}>
      {saves && (
        <div className={handles.cvNotice}>
          <InlineNotice tone="info">{PASSWORD_NOTICE}</InlineNotice>
        </div>
      )}
      {withUsername && (
        <label className={handles.cvField} htmlFor={`${id}-user`}>
          Nome da conta no fórum
          <input
            id={`${id}-user`}
            className={handles.cvInput}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            maxLength={64}
            autoComplete="off"
            autoCapitalize="none"
            required
          />
        </label>
      )}
      <label className={handles.cvField} htmlFor={`${id}-pass`}>
        {passwordLabel}
        <input
          id={`${id}-pass`}
          className={handles.cvInput}
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          maxLength={128}
          autoComplete="off"
          required
        />
      </label>
      <div className={handles.cvFormActions}>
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
