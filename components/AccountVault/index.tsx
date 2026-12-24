'use client';

import Image from 'next/image';
import { useCssHandles, applyModifiers } from '@/hooks/useCssHandles';
import { PASSWORD_NOTICE, type IScreenAccount } from '@/lib/vaultScreen';
import { useAccountVault } from './useAccountVault';
import { useForumReturn } from './useForumReturn';
import PasswordForm from '../PasswordForm';
import FieldsForm from '../FieldsForm';
import ConfirmModal from '../ConfirmModal';
import InlineNotice from '../InlineNotice';
import PageState from '../PageState';
import Spinner from '../Spinner';
import { AlertIcon, ForumIcon, LockIcon } from '../Icons';
import { buttonClass } from '../VaultButton';
import AccountVaultHandles from './handles';
import '@/styles/components/accountVault.scss';

interface IProps {
  forumOrigin: string;
}

const MAX_ACCOUNTS = 5;

/** `/contas`: the saved forum accounts that the forum switcher can open. */
const AccountVault = ({ forumOrigin }: IProps) => {
  const handles = useCssHandles(AccountVaultHandles);
  const vault = useAccountVault(forumOrigin);
  const forumHref = useForumReturn(forumOrigin);
  const { view, note, busy, confirm, step } = vault;
  const hasEmail = view.state === 'ready' && !!view.email;

  const header = (
    <header className={handles.cvHead}>
      <a className={buttonClass('ghost')} href={forumHref}>
        <ForumIcon />
        Voltar ao fórum
      </a>
      <h1 className={handles.cvTitle}>Contas do fórum</h1>
      <p className={handles.cvLead}>
        Salve suas contas aqui e troque entre elas com um clique no fórum. Os
        administradores do fórum podem ver quais contas são suas.
      </p>
    </header>
  );

  const renderAccount = (account: IScreenAccount, current: number) => (
    <li key={account.forumUserId} className={handles.cvRow}>
      <div className={handles.cvWho}>
        <span className={handles.cvAvatar}>
          {account.avatarUrl ? (
            <Image
              src={account.avatarUrl}
              width={40}
              height={40}
              unoptimized
              alt=""
            />
          ) : (
            account.username.charAt(0).toUpperCase()
          )}
        </span>
        <span className={handles.cvName}>{account.username}</span>
        {account.forumUserId === current && (
          <span className={handles.cvTag}>atual</span>
        )}
        {account.locked && (
          <span className={handles.cvTag}>bloqueada neste navegador</span>
        )}
      </div>
      {vault.editing?.id === account.forumUserId &&
      vault.editing.mode === 'unlock' ? (
        <PasswordForm
          passwordLabel={`Senha da conta ${account.username}`}
          submitLabel="Desbloquear"
          busy={busy}
          onSubmit={({ password }) =>
            void vault.unlock(account.forumUserId, password)
          }
          onCancel={() => vault.setEditing(null)}
        />
      ) : vault.editing?.id === account.forumUserId ? (
        <PasswordForm
          saves
          passwordLabel={`Nova senha de ${account.username}`}
          submitLabel="Salvar senha"
          busy={busy}
          onSubmit={({ password }) =>
            void vault.updatePassword(account.forumUserId, password)
          }
          onCancel={() => vault.setEditing(null)}
        />
      ) : (
        <div className={handles.cvActions}>
          {account.locked && hasEmail && (
            <button
              type="button"
              className={buttonClass('primary')}
              onClick={() =>
                vault.setEditing({ id: account.forumUserId, mode: 'unlock' })
              }
              aria-label={`Desbloquear ${account.username}`}
            >
              Desbloquear
            </button>
          )}
          {hasEmail && (
            <button
              type="button"
              className={buttonClass('secondary')}
              onClick={() =>
                vault.setEditing({ id: account.forumUserId, mode: 'update' })
              }
              aria-label={`Atualizar senha de ${account.username}`}
            >
              Atualizar senha
            </button>
          )}
          <button
            type="button"
            className={buttonClass('danger')}
            onClick={() => vault.setConfirm({ action: 'remove', account })}
            aria-label={`Remover ${account.username}`}
          >
            Remover
          </button>
        </div>
      )}
    </li>
  );

  const pendingBox = 'pending' in view && view.pending && (
    <section className={handles.cvBox}>
      <h2 className={handles.cvHeading}>
        Falta confirmar {view.pending.username}
      </h2>
      <p className={handles.cvLead}>
        Com o fórum logado em {view.pending.username}, confirme para provar que
        a conta é sua.
      </p>
      <div className={handles.cvActions}>
        <button
          type="button"
          className={buttonClass('primary')}
          onClick={() => vault.prove('/contas/confirmar')}
        >
          Confirmar conta {view.pending.username}
        </button>
        <button
          type="button"
          className={buttonClass('ghost')}
          onClick={() => void vault.cancelPending()}
          disabled={busy}
        >
          Cancelar pedido
        </button>
      </div>
    </section>
  );

  const emailForm = (submitLabel: string, onCancel?: () => void) => (
    <FieldsForm
      key="email"
      fields={[{ name: 'email', label: 'Seu e-mail', type: 'email' }]}
      submitLabel={submitLabel}
      busy={busy}
      onSubmit={({ email }) => void vault.requestEmail(email)}
      onCancel={onCancel}
    />
  );

  const emailSection = view.state === 'ready' && (
    <section className={handles.cvSection} aria-labelledby="cv-h-email">
      <h2 id="cv-h-email" className={handles.cvHeading}>
        E-mail
      </h2>
      <div className={handles.cvBox}>
        {step?.kind === 'email' ? (
          <>
            <p className={handles.cvLead}>
              Enviamos um código para {step.email}
              {step.current
                ? ` e outro para o endereço atual, ${step.current}. Digite os dois.`
                : '.'}
            </p>
            <FieldsForm
              key="code"
              fields={[
                ...(step.current
                  ? [
                      {
                        name: 'currentCode',
                        label: `Código enviado a ${step.current}`,
                        type: 'code' as const,
                      },
                    ]
                  : []),
                {
                  name: 'code',
                  label: `Código enviado a ${step.email}`,
                  type: 'code' as const,
                },
              ]}
              submitLabel="Confirmar e-mail"
              busy={busy}
              cancelLabel="Pedir outro código"
              onSubmit={({ code, currentCode }) =>
                void vault.confirmEmail(code, currentCode)
              }
              onCancel={vault.cancelStep}
            />
          </>
        ) : !view.email ? (
          <>
            <p className={handles.cvLead}>
              Confirme um e-mail para voltar a trocar de conta e salvar senhas.
              Ele vale para todas as suas contas e recebe os códigos e avisos.
            </p>
            {emailForm('Enviar código')}
          </>
        ) : vault.changingEmail ? (
          <>
            <p className={handles.cvLead}>
              Vai um código para {view.email} e outro para o novo endereço. Sem
              acesso ao atual, apague todas as senhas salvas e comece de novo.
            </p>
            {emailForm('Enviar códigos', vault.cancelStep)}
          </>
        ) : (
          <>
            <p className={handles.cvLead}>
              Códigos e avisos vão para {view.email}.
            </p>
            <div className={handles.cvActions}>
              <button
                type="button"
                className={buttonClass('secondary')}
                onClick={vault.startEmailChange}
              >
                Trocar e-mail
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );

  let content;
  if (view.state === 'loading') {
    content = (
      <div className={handles.cvSkeleton}>
        <Spinner>Carregando suas contas…</Spinner>
      </div>
    );
  } else if (view.state === 'error') {
    content = (
      <PageState
        icon={<AlertIcon />}
        tone="error"
        title="Não foi possível carregar suas contas"
        text={view.message}
      >
        <button
          type="button"
          className={buttonClass('secondary')}
          onClick={vault.retry}
        >
          Tentar de novo
        </button>
      </PageState>
    );
  } else if (view.state === 'unproven') {
    content = (
      <PageState
        icon={<LockIcon />}
        title="Entre no fórum para continuar"
        text="Não conseguimos confirmar sua conta. Entre no fórum com a conta que quer gerenciar e tente de novo."
      >
        <button
          type="button"
          className={buttonClass('primary')}
          onClick={() => vault.prove('/contas')}
        >
          Tentar de novo
        </button>
      </PageState>
    );
  } else if (view.state === 'none') {
    content = view.pending ? (
      pendingBox
    ) : (
      <section className={handles.cvBox}>
        <h2 className={handles.cvHeading}>Salve a conta {view.currentName}</h2>
        {step?.kind === 'signup' ? (
          <>
            <p className={handles.cvLead}>
              Enviamos um código para {step.email}. Confira o nome: a senha será
              guardada para {view.currentName}.
            </p>
            <FieldsForm
              key="signup"
              notice={PASSWORD_NOTICE}
              fields={[
                { name: 'code', label: 'Código do e-mail', type: 'code' },
                {
                  name: 'password',
                  label: `Senha da conta ${view.currentName}`,
                  type: 'password',
                },
              ]}
              submitLabel={`Salvar senha de ${view.currentName}`}
              busy={busy}
              cancelLabel="Pedir outro código"
              onSubmit={({ code, password }) =>
                void vault.createGroup(password, code)
              }
              onCancel={vault.cancelStep}
            />
          </>
        ) : (
          <>
            <p className={handles.cvLead}>
              Antes de salvar a primeira senha, confirme um e-mail. Ele recebe
              os códigos para autorizar navegadores e os avisos de atividade.
              Depois você adiciona as outras contas.
            </p>
            {emailForm('Enviar código')}
          </>
        )}
      </section>
    );
  } else if (view.state === 'unauthorised') {
    content = (
      <section className={handles.cvBox}>
        <h2 className={handles.cvHeading}>Autorize este navegador</h2>
        {step?.kind === 'authorise' ? (
          <>
            <p className={handles.cvLead}>
              Enviamos um código para {step.email}. Digite para autorizar este
              navegador.
            </p>
            <FieldsForm
              key="authorise"
              fields={[
                { name: 'code', label: 'Código do e-mail', type: 'code' },
              ]}
              submitLabel="Autorizar"
              busy={busy}
              cancelLabel="Pedir outro código"
              onSubmit={({ code }) => void vault.confirmAuthorise(code)}
              onCancel={vault.cancelStep}
            />
          </>
        ) : (
          <>
            <p className={handles.cvLead}>
              Digite a senha de qualquer uma das suas contas salvas; depois
              pedimos um código enviado ao seu e-mail. A troca é liberada para
              essa conta; as outras pedem a própria senha.
            </p>
            <PasswordForm
              passwordLabel="Senha de uma conta salva"
              submitLabel="Continuar"
              busy={busy}
              onSubmit={({ password }) => void vault.authorise(password)}
            />
          </>
        )}
        <p className={handles.cvLead}>
          Não lembra nenhuma ou perdeu o acesso ao e-mail? Recomece: a conta{' '}
          {view.currentName} sai do grupo e você pode salvá-la de novo.
        </p>
        <div className={handles.cvActions}>
          <button
            type="button"
            className={buttonClass('danger')}
            onClick={() =>
              vault.setConfirm({ action: 'restart', name: view.currentName })
            }
            disabled={busy}
          >
            Recomeçar a conta {view.currentName}
          </button>
        </div>
      </section>
    );
  } else {
    content = (
      <>
        {!view.email && emailSection}
        {pendingBox}
        <section className={handles.cvSection} aria-labelledby="cv-h-list">
          <h2 id="cv-h-list" className={handles.cvHeading}>
            Contas salvas
          </h2>
          <ul className={`${handles.cvBox} ${handles.cvList}`}>
            {view.accounts.map((a) => renderAccount(a, view.current))}
          </ul>
        </section>
        {!!view.email && emailSection}
        {view.email && (
          <section
            id="adicionar"
            className={handles.cvSection}
            aria-labelledby="cv-h-add"
          >
            <h2 id="cv-h-add" className={handles.cvHeading}>
              Adicionar conta
            </h2>
            <div className={handles.cvBox}>
              {view.accounts.length >= MAX_ACCOUNTS ? (
                <p className={handles.cvLead}>
                  Você chegou ao limite de {MAX_ACCOUNTS} contas.
                </p>
              ) : (
                <>
                  <p className={handles.cvLead}>
                    O fórum sai da conta atual, entra na nova e a vincula
                    sozinho. Você termina logado nela.
                  </p>
                  <PasswordForm
                    saves
                    withUsername
                    submitLabel="Adicionar conta"
                    busy={busy}
                    onSubmit={({ username, password }) =>
                      void vault.addAccount(username, password)
                    }
                  />
                </>
              )}
            </div>
          </section>
        )}
        <div className={handles.cvActions}>
          <button
            type="button"
            className={buttonClass('danger')}
            onClick={() => vault.setConfirm({ action: 'deleteAll' })}
            disabled={busy}
          >
            Apagar todas as senhas salvas
          </button>
        </div>
      </>
    );
  }

  const confirmText =
    confirm?.action === 'remove'
      ? {
          title: `Remover ${confirm.account.username}?`,
          message:
            'A senha salva desta conta é apagada. A conta no fórum não muda.',
          label: 'Remover',
        }
      : confirm?.action === 'restart'
        ? {
            title: `Recomeçar a conta ${confirm.name}?`,
            message: `${confirm.name} sai do grupo em que está e a senha salva dela é apagada.`,
            label: 'Recomeçar',
          }
        : confirm?.action === 'disconnect'
          ? {
              title: 'Desconectar este navegador?',
              message:
                'Este navegador deixa de trocar e de gerenciar contas até você digitar uma senha salva de novo. As senhas salvas continuam.',
              label: 'Desconectar',
            }
          : {
              title: 'Apagar todas as senhas salvas?',
              message:
                'Todas as contas saem da lista e todos os navegadores perdem a autorização. As contas no fórum não mudam.',
              label: 'Apagar tudo',
            };

  return (
    <div
      className={`${handles.cvPage} ${applyModifiers(handles.cvPage, view.state)}`}
      aria-busy={view.state === 'loading' || busy}
    >
      {header}
      {note && (
        <InlineNotice tone={note.tone} onDismiss={vault.dismissNote}>
          {note.text}
        </InlineNotice>
      )}
      {content}
      {view.state !== 'loading' && view.state !== 'error' && (
        <div className={handles.cvActions}>
          <button
            type="button"
            className={buttonClass('ghost')}
            onClick={() => vault.setConfirm({ action: 'disconnect' })}
            disabled={busy}
          >
            Desconectar este navegador
          </button>
        </div>
      )}
      <ConfirmModal
        isOpen={!!confirm}
        title={confirmText.title}
        message={confirmText.message}
        confirmLabel={confirmText.label}
        onConfirm={vault.runConfirm}
        onClose={() => vault.setConfirm(null)}
      />
    </div>
  );
};

export default AccountVault;
