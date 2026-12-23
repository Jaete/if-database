'use client';

import Image from 'next/image';
import { useCssHandles, applyModifiers } from '@/hooks/useCssHandles';
import type { IScreenAccount } from '@/lib/vaultScreen';
import { useAccountVault } from './useAccountVault';
import PasswordForm from '../PasswordForm';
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
  const { view, note, busy, confirm } = vault;

  const header = (
    <header className={handles.cvHead}>
      <a className={buttonClass('ghost')} href={`${forumOrigin}/forum`}>
        <ForumIcon />
        Voltar ao fórum
      </a>
      <h1 className={handles.cvTitle}>Contas do fórum</h1>
      <p className={handles.cvLead}>
        Salve suas contas aqui e troque entre elas com um clique no fórum. Só
        você vê que elas estão juntas.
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
          {account.locked && (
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
        title="Confirme sua conta do fórum"
        text="Antes de mostrar qualquer coisa, precisamos ter certeza de que a conta aberta no fórum é sua."
      >
        <button
          type="button"
          className={buttonClass('primary')}
          onClick={() => vault.prove('/contas')}
        >
          Confirmar minha conta do fórum
        </button>
      </PageState>
    );
  } else if (view.state === 'none') {
    content = view.pending ? (
      pendingBox
    ) : (
      <section className={handles.cvBox}>
        <h2 className={handles.cvHeading}>Salve a conta {view.currentName}</h2>
        <p className={handles.cvLead}>
          Confira o nome: a senha será guardada para {view.currentName}. Depois
          você adiciona as outras.
        </p>
        <PasswordForm
          saves
          passwordLabel={`Senha da conta ${view.currentName}`}
          submitLabel={`Salvar senha de ${view.currentName}`}
          busy={busy}
          onSubmit={({ password }) => void vault.createGroup(password)}
        />
      </section>
    );
  } else if (view.state === 'unauthorised') {
    content = (
      <section className={handles.cvBox}>
        <h2 className={handles.cvHeading}>Autorize este navegador</h2>
        <p className={handles.cvLead}>
          Digite a senha de qualquer uma das suas contas salvas. Ela libera este
          navegador e a troca para essa conta; as outras pedem a própria senha.
        </p>
        <PasswordForm
          passwordLabel="Senha de uma conta salva"
          submitLabel="Autorizar"
          busy={busy}
          onSubmit={({ password }) => void vault.authorise(password)}
        />
        <p className={handles.cvLead}>
          Não lembra nenhuma? Recomece: a conta {view.currentName} sai do grupo
          e você pode salvá-la de novo.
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
        {pendingBox}
        <section className={handles.cvSection} aria-labelledby="cv-h-list">
          <h2 id="cv-h-list" className={handles.cvHeading}>
            Contas salvas
          </h2>
          <ul className={`${handles.cvBox} ${handles.cvList}`}>
            {view.accounts.map((a) => renderAccount(a, view.current))}
          </ul>
        </section>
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
                  O fórum vai entrar na conta nova para confirmar que ela é sua.
                  No fim, clique em “Vincular”.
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
