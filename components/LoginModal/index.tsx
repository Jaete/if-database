'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useLoginModal } from './useLoginModal';
import AlertModal from '../AlertModal';
import ConfirmModal from '../ConfirmModal';
import LoginModalHandles from './handles';
import '@/styles/components/loginModal.scss';

const LoginModal = () => {
  const handles = useCssHandles(LoginModalHandles);
  const {
    fromAlerts,
    isLoading,
    mode,
    username,
    setUsername,
    password,
    setPassword,
    error,
    submitting,
    handleLogin,
    handleRegister,
    switchMode,
    handleForumLogin,
    forumAccountAlert,
    dismissForumAccountAlert,
    showResumePrompt,
    forumLink,
    dismissResumePrompt,
  } = useLoginModal();

  if (isLoading) {
    return (
      <div className={handles.loginOverlay}>
        <div className={handles.card}>
          <div className={handles.loadingSpinner} />
        </div>
      </div>
    );
  }

  // Coming from the alerts page, the forum login is the one that works there.
  const primary = fromAlerts
    ? ` ${applyModifiers(handles.forumBtn, 'primary')}`
    : '';
  const forumButton = (
    <button
      className={`${handles.forumBtn}${primary}`}
      type="button"
      onClick={handleForumLogin}
      disabled={submitting}
    >
      ENTRAR COM O FÓRUM
    </button>
  );
  const divider = (
    <div className={handles.divider}>
      <span className={handles.dividerText}>ou</span>
    </div>
  );
  const submitClass = `${handles.submitBtn}${
    fromAlerts ? ` ${applyModifiers(handles.submitBtn, 'secondary')}` : ''
  }`;

  return (
    <>
      <div className={handles.loginOverlay}>
        <div className={handles.card}>
          <h1 className={handles.title}>BESTIÁRIO DE TERRALÉM</h1>
          {fromAlerts && (
            <>
              <p className={handles.why}>
                Entre para escolher onde receber os avisos de aventura.
              </p>
              {forumButton}
              {divider}
            </>
          )}
          {mode === 'login' ? (
            <form className={handles.form} onSubmit={handleLogin}>
              <div className={handles.inputGroup}>
                <label className={handles.inputLabel} htmlFor="login-username">
                  Usuário
                </label>
                <input
                  id="login-username"
                  className={handles.input}
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Digite seu usuário"
                  autoFocus={!fromAlerts}
                  disabled={submitting}
                />
              </div>
              <div className={handles.inputGroup}>
                <label className={handles.inputLabel} htmlFor="login-password">
                  Senha
                </label>
                <input
                  id="login-password"
                  className={handles.input}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite sua senha"
                  disabled={submitting}
                />
              </div>
              {error && <p className={handles.errorMsg}>{error}</p>}
              <button
                className={submitClass}
                type="submit"
                disabled={submitting || !username || !password}
              >
                {submitting ? 'Entrando...' : 'ENTRAR'}
              </button>
            </form>
          ) : (
            <form className={handles.form} onSubmit={handleRegister}>
              <div className={handles.inputGroup}>
                <label className={handles.inputLabel} htmlFor="reg-username">
                  Usuário
                </label>
                <input
                  id="reg-username"
                  className={handles.input}
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Mínimo de 3 caracteres"
                  autoFocus={!fromAlerts}
                  disabled={submitting}
                />
              </div>
              <div className={handles.inputGroup}>
                <label className={handles.inputLabel} htmlFor="reg-password">
                  Senha
                </label>
                <input
                  id="reg-password"
                  className={handles.input}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo de 4 caracteres"
                  disabled={submitting}
                />
              </div>
              {error && <p className={handles.errorMsg}>{error}</p>}
              <button
                className={submitClass}
                type="submit"
                disabled={submitting || !username || !password}
              >
                {submitting ? 'Criando...' : 'CRIAR CONTA'}
              </button>
            </form>
          )}
          {!fromAlerts && (
            <>
              {divider}
              {forumButton}
            </>
          )}
          <p className={handles.toggleText}>
            {mode === 'login' ? (
              <>
                Não tem conta?{' '}
                <button className={handles.toggleLink} onClick={switchMode}>
                  Criar conta
                </button>
              </>
            ) : (
              <>
                Já tem conta?{' '}
                <button className={handles.toggleLink} onClick={switchMode}>
                  Fazer login
                </button>
              </>
            )}
          </p>
        </div>
      </div>
      <AlertModal
        isOpen={!!forumAccountAlert}
        title="Conta vinculada ao fórum"
        message={forumAccountAlert}
        label="Entrar pelo fórum"
        onClose={() => {
          dismissForumAccountAlert();
          handleForumLogin();
        }}
      />
      <ConfirmModal
        isOpen={showResumePrompt}
        title="Conta do fórum"
        message={`Sua conta está vinculada ao fórum como "${forumLink}". Deseja entrar pelo fórum?`}
        confirmLabel="Entrar"
        cancelLabel="Agora não"
        onClose={dismissResumePrompt}
        onConfirm={handleForumLogin}
      />
    </>
  );
};

export default LoginModal;
