'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { ofType } from '@/lib/alertScreen';
import { useAlertSettings } from './useAlertSettings';
import AdventureMutes from './AdventureMutes';
import AlertGate from './AlertGate';
import AlertMatrix from './AlertMatrix';
import AlertSkeleton from './AlertSkeleton';
import DiscordChannel from './DiscordChannel';
import ObsidianChannel from './ObsidianChannel';
import ConfirmModal from '../ConfirmModal';
import { ForumIcon } from '../Icons';
import InlineNotice from '../InlineNotice';
import AlertSettingsHandles from './handles';
import '@/styles/components/alertSettings.scss';

interface IProps {
  discordResult: string | null;
  ssoError: string | null;
  confirmed: boolean;
  forumOrigin: string;
}

/** `/avisos`: where the adventure alerts arrive besides the forum bell. */
const AlertSettings = ({
  discordResult,
  ssoError,
  confirmed,
  forumOrigin,
}: IProps) => {
  const handles = useCssHandles(AlertSettingsHandles);
  const settings = useAlertSettings({ discordResult, ssoError, confirmed });
  const { view, data, notes, confirm } = settings;

  const forumLink = (
    <a
      className={`${handles.avBtn} ${handles.avBtn}--sm ${handles.avBtn}--ghost ${handles.avBack}`}
      href={`${forumOrigin}/`}
    >
      <ForumIcon />
      Voltar ao fórum
    </a>
  );

  if (view === 'unverified' || view === 'verifying' || view === 'error') {
    return (
      <div className={handles.avPage}>
        {forumLink}
        {notes.top && (
          <InlineNotice tone={notes.top.tone}>{notes.top.text}</InlineNotice>
        )}
        <AlertGate
          view={view}
          proofMessage={settings.proofMessage}
          onConfirm={settings.confirmAccount}
          onDismiss={settings.dismissProofError}
          onRetry={settings.retryLoad}
        />
      </div>
    );
  }

  const header = (
    <header className={handles.avHead}>
      {forumLink}
      <h1 className={handles.avTitle}>Avisos de aventura</h1>
      <p className={handles.avLead}>
        Receba também no Discord e no Obsidian os avisos que já aparecem no
        sino. O sino continua igual, com ou sem eles.
      </p>
    </header>
  );

  if (view === 'loading' || !data) {
    return (
      <div className={handles.avPage} aria-busy="true">
        {header}
        <AlertSkeleton />
      </div>
    );
  }

  const devices = ofType(data.channels, 'obsidian');
  const discordName = ofType(data.channels, 'discord')[0]?.discord?.username;
  const removing = confirm?.action === 'remove' ? confirm.channel : null;
  const confirmText = removing
    ? {
        title: `Remover ${removing.obsidian?.deviceName}?`,
        message:
          devices.length > 1
            ? 'Este aparelho deixa de receber avisos. Para usá-lo de novo, gere outro código.'
            : 'É o último aparelho: o Obsidian será desconectado e os dados deste canal, apagados.',
        label: 'Remover',
      }
    : confirm?.action === 'disconnect' && confirm.type === 'discord'
      ? {
          title: 'Desconectar o Discord?',
          message: `O bot deixa de marcar você, e seu nome passa a aparecer sem marcação. O vínculo com a conta ${discordName} e as suas escolhas do Discord serão apagados. As mensagens já postadas ficam no canal. O sino do fórum continua avisando.`,
          label: 'Desconectar',
        }
      : {
          title: 'Desconectar o Obsidian?',
          message: `Todos os aparelhos pareados (${devices.length}) deixam de receber avisos e os dados deste canal serão apagados. O sino do fórum continua avisando.`,
          label: 'Desconectar',
        };

  return (
    <div className={handles.avPage}>
      {header}
      {notes.top && (
        <div className={handles.avTopNote}>
          <InlineNotice
            tone={notes.top.tone}
            onDismiss={() => settings.note('top', undefined)}
          >
            {notes.top.text}
          </InlineNotice>
        </div>
      )}
      <div className={handles.avGrid}>
        <div className={handles.avMain}>
          <section className={handles.avSection} aria-labelledby="av-h-ch">
            <h2 id="av-h-ch" className={handles.avHeading}>
              Onde receber
            </h2>
            <div className={handles.avBox}>
              <DiscordChannel data={data} settings={settings} />
              <ObsidianChannel data={data} settings={settings} />
            </div>
          </section>
          <AlertMatrix
            data={data}
            error={settings.saveError === 'matrix'}
            onToggle={settings.toggleKind}
            onDismissError={settings.dismissSaveError}
          />
        </div>
        <div className={handles.avAside}>
          <AdventureMutes
            data={data}
            forumOrigin={forumOrigin}
            error={settings.saveError === 'adventures'}
            onToggle={settings.toggleAdventure}
            onDismissError={settings.dismissSaveError}
          />
          <section className={handles.avPrivacy} aria-labelledby="av-h-privacy">
            <h2 id="av-h-privacy" className={handles.avHeading}>
              O que fica guardado
            </h2>
            <ul>
              <li>
                <b>Discord:</b> o identificador e o nome da sua conta.
              </li>
              <li>
                <b>Obsidian:</b> o nome e o último contato de cada aparelho. O
                plugin não envia suas notas.
              </li>
              <li>
                <b>Dos dois:</b> as escolhas desta página e quais avisos já
                saíram, para não repetir.
              </li>
              <li>
                <b>Desconectar apaga tudo isso.</b> As mensagens já postadas no
                canal do Discord ficam lá.
              </li>
            </ul>
          </section>
        </div>
      </div>
      <p className={handles.avSr} role="status">
        {settings.announcement}
      </p>
      <ConfirmModal
        isOpen={!!confirm}
        title={confirmText.title}
        message={confirmText.message}
        confirmLabel={confirmText.label}
        onConfirm={settings.runConfirm}
        onClose={settings.closeConfirm}
      />
    </div>
  );
};

export default AlertSettings;
