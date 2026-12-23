import {
  App,
  Notice,
  Platform,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
} from 'obsidian';
import {
  appendAlerts,
  DEFAULT_APP_URL,
  NOTE_HEADER,
  NOTE_PATH,
  normalizeAppUrl,
  noticeText,
  type IAlertBatch,
} from './logic';
import { runStream, type StreamStatus } from './stream';

/** Goes to data.json, which may be synced: never put the token here. */
interface ISettings {
  appUrl: string;
}

/**
 * Kept in SecretStorage (this device only). The URL goes with the token, so a
 * synced or edited data.json cannot send it to another server.
 */
interface ISecret {
  url: string;
  token: string;
}

const SECRET_ID = 'if-database-avisos-token';

const STATUS_TEXT: Record<StreamStatus, string> = {
  connecting: 'Conectando…',
  connected: 'Conectado. Os avisos chegam com o Obsidian aberto.',
  waiting: 'Sem conexão com o app. Tentando de novo…',
};

export default class AvisosIfPlugin extends Plugin {
  settings: ISettings = { appUrl: DEFAULT_APP_URL };
  status: StreamStatus = 'connecting';
  /** Set while the settings tab shows the status, to redraw it. */
  onStatusChange: (() => void) | null = null;
  private stream: AbortController | null = null;
  private wake: (() => void) | null = null;

  async onload() {
    this.settings = { ...this.settings, ...(await this.loadData()) };
    this.addSettingTab(new AvisosSettingTab(this.app, this));
    this.registerDomEvent(window, 'online', () => this.wake?.());
    this.registerDomEvent(document, 'visibilitychange', () => {
      if (document.visibilityState === 'visible') this.wake?.();
    });
    this.app.workspace.onLayoutReady(() => this.connect());
  }

  onunload() {
    this.stopStream();
  }

  readSecret(): ISecret | null {
    try {
      const raw = this.app.secretStorage.getSecret(SECRET_ID);
      const secret = raw ? (JSON.parse(raw) as ISecret) : null;
      return secret?.token && secret.url ? secret : null;
    } catch {
      return null;
    }
  }

  private forgetSecret() {
    // SecretStorage has no delete: an empty value means "not paired".
    this.app.secretStorage.setSecret(SECRET_ID, '');
  }

  private stopStream() {
    this.stream?.abort();
    this.stream = null;
  }

  connect() {
    this.stopStream();
    const secret = this.readSecret();
    if (!secret) return;
    const controller = new AbortController();
    this.stream = controller;
    this.status = 'connecting';
    void runStream({
      url: secret.url,
      token: secret.token,
      signal: controller.signal,
      fetch: (input, init) => fetch(input, init),
      onStatus: (status) => {
        this.status = status;
        this.onStatusChange?.();
      },
      onAlerts: (batch) => this.receive(secret, batch),
      sleep: (ms, signal) =>
        new Promise((resolve) => {
          const done = () => {
            window.clearTimeout(timer);
            signal.removeEventListener('abort', done);
            this.wake = null;
            resolve();
          };
          const timer = window.setTimeout(done, ms);
          signal.addEventListener('abort', done);
          this.wake = done;
        }),
    }).then((end) => {
      if (end !== 'unauthorized' || controller.signal.aborted) return;
      this.forgetSecret();
      new Notice(
        'Avisos IF: este aparelho foi desconectado. Pareie de novo nas configurações do plugin.',
        0
      );
    });
  }

  private async noteFile(): Promise<TFile> {
    const found = this.app.vault.getFileByPath(NOTE_PATH);
    if (found) return found;
    try {
      return await this.app.vault.create(NOTE_PATH, NOTE_HEADER);
    } catch (error) {
      const again = this.app.vault.getFileByPath(NOTE_PATH);
      if (again) return again;
      throw error;
    }
  }

  private async receive(secret: ISecret, batch: IAlertBatch) {
    if (!batch.items.length) return;
    let added: IAlertBatch['items'] = [];
    await this.app.vault.process(await this.noteFile(), (content) => {
      const result = appendAlerts(content, batch);
      added = result.added;
      return result.content;
    });
    if (added.length) {
      const text = noticeText(batch, added);
      new Notice(text, 10_000);
      this.notifySystem(text);
    }
    // Only ids go back: nothing from the vault is sent.
    try {
      await fetch(`${secret.url}/api/alerts/obsidian/ack`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secret.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ids: batch.items.map((i) => i.id) }),
      });
    } catch {
      // Sent again on the next connection; the note will not repeat it.
    }
  }

  /**
   * The in-app notice is missed when Obsidian is behind another window. Sent
   * even when focused: a focus check could hold it back.
   * Desktop only: the mobile app has no system notification for plugins.
   */
  private notifySystem(text: string) {
    if (!Platform.isDesktopApp) return;
    try {
      const notification = new Notification('Avisos IF', { body: text });
      notification.onclick = () => window.focus();
    } catch {
      // The in-app notice and the note are still there.
    }
  }

  /** Returns the message to show. */
  async pair(code: string): Promise<string> {
    const url = normalizeAppUrl(this.settings.appUrl);
    if (!url)
      return 'Confira o endereço do app (precisa começar com https://).';
    if (!code.trim()) return 'Digite o código de pareamento.';
    try {
      const response = await fetch(`${url}/api/alerts/obsidian/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code.trim(),
          deviceName: Platform.isMobile
            ? 'Obsidian no celular'
            : 'Obsidian no computador',
        }),
      });
      const body = (await response.json()) as {
        token?: string;
        error?: string;
      };
      if (!response.ok || !body.token) {
        return body.error ?? 'Não foi possível parear.';
      }
      const secret: ISecret = { url, token: body.token };
      this.app.secretStorage.setSecret(SECRET_ID, JSON.stringify(secret));
      this.connect();
      return 'Aparelho pareado.';
    } catch {
      return 'Não foi possível falar com o app. Confira a internet e o endereço.';
    }
  }

  async disconnect(): Promise<string> {
    const secret = this.readSecret();
    this.stopStream();
    this.forgetSecret();
    if (!secret) return 'Aparelho desconectado.';
    try {
      const response = await fetch(`${secret.url}/api/alerts/obsidian/pair`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${secret.token}` },
      });
      if (response.ok || response.status === 401) {
        return 'Aparelho desconectado.';
      }
    } catch {
      // Told below.
    }
    return 'Desconectado aqui, mas o app não respondeu: o aparelho pode continuar na lista da sua conta.';
  }
}

class AvisosSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private plugin: AvisosIfPlugin
  ) {
    super(app, plugin);
  }

  hide(): void {
    this.plugin.onStatusChange = null;
  }

  display(): void {
    const { containerEl, plugin } = this;
    containerEl.empty();
    plugin.onStatusChange = null;
    const paired = plugin.readSecret();

    if (paired) {
      const describe = () => `${paired.url} · ${STATUS_TEXT[plugin.status]}`;
      const row = new Setting(containerEl)
        .setName('Aparelho pareado')
        .setDesc(describe())
        .addButton((button) =>
          button.setButtonText('Desconectar').onClick(async () => {
            button.setDisabled(true);
            new Notice(await plugin.disconnect());
            this.display();
          })
        );
      plugin.onStatusChange = () => row.setDesc(describe());
      return;
    }

    new Setting(containerEl)
      .setName('Endereço do app')
      .setDesc('Deixe como está, a não ser que o narrador informe outro.')
      .addText((text) =>
        text
          .setPlaceholder('https://…')
          .setValue(plugin.settings.appUrl)
          .onChange(async (value) => {
            plugin.settings.appUrl = value;
            await plugin.saveData(plugin.settings);
          })
      );

    let code = '';
    new Setting(containerEl)
      .setName('Código de pareamento')
      .setDesc('Gerado no IF Database. Vale por 10 minutos, uma vez só.')
      .addText((text) =>
        text.setPlaceholder('XXXX-XXXX-XXXX-XXXX').onChange((value) => {
          code = value;
        })
      )
      .addButton((button) =>
        button
          .setButtonText('Parear')
          .setCta()
          .onClick(async () => {
            button.setDisabled(true);
            new Notice(await plugin.pair(code));
            this.display();
          })
      );
  }
}
