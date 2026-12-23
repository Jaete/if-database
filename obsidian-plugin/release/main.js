"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => AvisosIfPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");

// src/logic.ts
var DEFAULT_APP_URL = "https://if-database.onrender.com";
var NOTE_PATH = "Avisos IF.md";
var NOTE_HEADER = "# Avisos IF\n";
var BACKOFF_MIN_MS = 5e3;
var BACKOFF_MAX_MS = 5 * 6e4;
var backoffDelay = (attempt) => Math.min(BACKOFF_MIN_MS * 2 ** Math.min(attempt, 10), BACKOFF_MAX_MS);
function normalizeAppUrl(value) {
  try {
    const url = new URL(value.trim());
    const local = ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}
function createSseParser() {
  let buffer = "";
  return (chunk) => {
    buffer = (buffer + chunk).replace(/\r\n/g, "\n");
    const out = [];
    let end = buffer.indexOf("\n\n");
    while (end >= 0) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      let event = "message";
      const data = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) {
          data.push(line.slice(5).replace(/^ /, ""));
        }
      }
      if (data.length) out.push({ event, data: data.join("\n") });
      end = buffer.indexOf("\n\n");
    }
    return out;
  };
}
function parseAlertBatch(data) {
  let raw;
  try {
    raw = JSON.parse(data) ?? {};
  } catch {
    return { backlog: false, items: [] };
  }
  const items = (Array.isArray(raw.items) ? raw.items : []).filter(
    (i) => !!i && typeof i.id === "string" && typeof i.key === "string" && typeof i.topicTitle === "string" && typeof i.text === "string" && typeof i.createdAt === "string"
  );
  return { backlog: raw.backlog === true, items };
}
var oneLine = (value) => value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim();
var escapeMarkdown = (value) => oneLine(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\\`*_~=|#^[\]$%!{}]/g, "\\$&").replace(/([a-z][a-z0-9+.-]*):(?=\S)/gi, "$1:​").replace(/www\./gi, (www) => `${www.slice(0, 3)}​.`).replace(/@(?=\S)/g, "@​");
var safeUrl = (url) => typeof url === "string" && /^https:\/\/[^\s()<>[\]`\\"]+$/.test(url) ? url : null;
var alertMarker = (key) => `%%if-aviso:${key.replace(/[^A-Za-z0-9:._-]/g, "")}%%`;
var pad = (n) => String(n).padStart(2, "0");
function when(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())} · `;
}
function formatAlertLine(item) {
  const url = safeUrl(item.url);
  return `- ${when(item.createdAt)}**${escapeMarkdown(item.topicTitle)}**: ` + escapeMarkdown(item.text) + (url ? ` ([abrir](${url}))` : "") + ` ${alertMarker(item.key)}`;
}
var backlogTitle = (count) => `${count} avisos enquanto você estava fora`;
function appendAlerts(content, batch) {
  const seen = /* @__PURE__ */ new Set();
  const added = batch.items.filter((item) => {
    const marker = alertMarker(item.key);
    if (seen.has(marker) || content.includes(marker)) return false;
    seen.add(marker);
    return true;
  });
  if (!added.length) return { content, added };
  const lines = added.map(formatAlertLine).join("\n");
  const title = batch.backlog && added.length > 1 ? `**${backlogTitle(added.length)}**

` : "";
  const base = (content.trim() ? content : NOTE_HEADER).replace(/\n+$/, "");
  const last = base.slice(base.lastIndexOf("\n") + 1);
  const gap = !title && last.startsWith("- ") ? "\n" : "\n\n";
  return { content: `${base}${gap}${title}${lines}
`, added };
}
function noticeText(batch, added) {
  if (added.length > 1) {
    return batch.backlog ? backlogTitle(added.length) : `${added.length} avisos novos`;
  }
  const [item] = added;
  return `${oneLine(item.topicTitle)}: ${oneLine(item.text)}`;
}

// src/stream.ts
async function runStream(options) {
  const { url, token, signal, onStatus, idleMs = 7e4 } = options;
  const headers = { Authorization: `Bearer ${token}` };
  let attempt = 0;
  while (!signal.aborted) {
    const connection = new AbortController();
    const abort = () => connection.abort();
    signal.addEventListener("abort", abort);
    let idle;
    const alive = () => {
      clearTimeout(idle);
      idle = setTimeout(abort, idleMs);
    };
    try {
      onStatus("connecting");
      alive();
      const response = await options.fetch(
        `${url}/api/alerts/obsidian/stream`,
        {
          headers,
          signal: connection.signal,
          cache: "no-store"
        }
      );
      if (response.status === 401) return "unauthorized";
      if (!response.ok || !response.body) throw new Error("unavailable");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parse = createSseParser();
      for (; ; ) {
        const { done, value } = await reader.read();
        if (done) break;
        alive();
        for (const e of parse(decoder.decode(value, { stream: true }))) {
          if (e.event === "revoked") return "unauthorized";
          if (e.event === "ready") {
            attempt = 0;
            onStatus("connected");
          }
          if (e.event === "alerts") {
            clearTimeout(idle);
            await options.onAlerts(parseAlertBatch(e.data));
            alive();
          }
        }
      }
    } catch {
    } finally {
      clearTimeout(idle);
      signal.removeEventListener("abort", abort);
      connection.abort();
    }
    if (signal.aborted) break;
    onStatus("waiting");
    await options.sleep(backoffDelay(attempt), signal);
    attempt += 1;
  }
  return "stopped";
}

// src/main.ts
var SECRET_ID = "if-database-avisos-token";
var STATUS_TEXT = {
  connecting: "Conectando…",
  connected: "Conectado. Os avisos chegam com o Obsidian aberto.",
  waiting: "Sem conexão com o app. Tentando de novo…"
};
var AvisosIfPlugin = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.settings = { appUrl: DEFAULT_APP_URL };
    this.status = "connecting";
    /** Set while the settings tab shows the status, to redraw it. */
    this.onStatusChange = null;
    this.stream = null;
    this.wake = null;
  }
  async onload() {
    this.settings = { ...this.settings, ...await this.loadData() };
    this.addSettingTab(new AvisosSettingTab(this.app, this));
    this.registerDomEvent(window, "online", () => this.wake?.());
    this.registerDomEvent(document, "visibilitychange", () => {
      if (document.visibilityState === "visible") this.wake?.();
    });
    this.app.workspace.onLayoutReady(() => this.connect());
  }
  onunload() {
    this.stopStream();
  }
  readSecret() {
    try {
      const raw = this.app.secretStorage.getSecret(SECRET_ID);
      const secret = raw ? JSON.parse(raw) : null;
      return secret?.token && secret.url ? secret : null;
    } catch {
      return null;
    }
  }
  forgetSecret() {
    this.app.secretStorage.setSecret(SECRET_ID, "");
  }
  stopStream() {
    this.stream?.abort();
    this.stream = null;
  }
  connect() {
    this.stopStream();
    const secret = this.readSecret();
    if (!secret) return;
    const controller = new AbortController();
    this.stream = controller;
    this.status = "connecting";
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
      sleep: (ms, signal) => new Promise((resolve) => {
        const done = () => {
          window.clearTimeout(timer);
          signal.removeEventListener("abort", done);
          this.wake = null;
          resolve();
        };
        const timer = window.setTimeout(done, ms);
        signal.addEventListener("abort", done);
        this.wake = done;
      })
    }).then((end) => {
      if (end !== "unauthorized" || controller.signal.aborted) return;
      this.forgetSecret();
      new import_obsidian.Notice(
        "Avisos IF: este aparelho foi desconectado. Pareie de novo nas configurações do plugin.",
        0
      );
    });
  }
  async noteFile() {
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
  async receive(secret, batch) {
    if (!batch.items.length) return;
    let added = [];
    await this.app.vault.process(await this.noteFile(), (content) => {
      const result = appendAlerts(content, batch);
      added = result.added;
      return result.content;
    });
    if (added.length) {
      const text = noticeText(batch, added);
      new import_obsidian.Notice(text, 1e4);
      this.notifySystem(text);
    }
    try {
      await fetch(`${secret.url}/api/alerts/obsidian/ack`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret.token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ ids: batch.items.map((i) => i.id) })
      });
    } catch {
    }
  }
  /**
   * The in-app notice is missed when Obsidian is behind another window. Sent
   * even when focused: a focus check could hold it back.
   * Desktop only: the mobile app has no system notification for plugins.
   */
  notifySystem(text) {
    if (!import_obsidian.Platform.isDesktopApp) return;
    try {
      const notification = new Notification("Avisos IF", { body: text });
      notification.onclick = () => window.focus();
    } catch {
    }
  }
  /** Returns the message to show. */
  async pair(code) {
    const url = normalizeAppUrl(this.settings.appUrl);
    if (!url)
      return "Confira o endereço do app (precisa começar com https://).";
    if (!code.trim()) return "Digite o código de pareamento.";
    try {
      const response = await fetch(`${url}/api/alerts/obsidian/pair`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim(),
          deviceName: import_obsidian.Platform.isMobile ? "Obsidian no celular" : "Obsidian no computador"
        })
      });
      const body = await response.json();
      if (!response.ok || !body.token) {
        return body.error ?? "Não foi possível parear.";
      }
      const secret = { url, token: body.token };
      this.app.secretStorage.setSecret(SECRET_ID, JSON.stringify(secret));
      this.connect();
      return "Aparelho pareado.";
    } catch {
      return "Não foi possível falar com o app. Confira a internet e o endereço.";
    }
  }
  async disconnect() {
    const secret = this.readSecret();
    this.stopStream();
    this.forgetSecret();
    if (!secret) return "Aparelho desconectado.";
    try {
      const response = await fetch(`${secret.url}/api/alerts/obsidian/pair`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${secret.token}` }
      });
      if (response.ok || response.status === 401) {
        return "Aparelho desconectado.";
      }
    } catch {
    }
    return "Desconectado aqui, mas o app não respondeu: o aparelho pode continuar na lista da sua conta.";
  }
};
var AvisosSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  hide() {
    this.plugin.onStatusChange = null;
  }
  display() {
    const { containerEl, plugin } = this;
    containerEl.empty();
    plugin.onStatusChange = null;
    const paired = plugin.readSecret();
    if (paired) {
      const describe = () => `${paired.url} · ${STATUS_TEXT[plugin.status]}`;
      const row = new import_obsidian.Setting(containerEl).setName("Aparelho pareado").setDesc(describe()).addButton(
        (button) => button.setButtonText("Desconectar").onClick(async () => {
          button.setDisabled(true);
          new import_obsidian.Notice(await plugin.disconnect());
          this.display();
        })
      );
      plugin.onStatusChange = () => row.setDesc(describe());
      return;
    }
    new import_obsidian.Setting(containerEl).setName("Endereço do app").setDesc("Deixe como está, a não ser que o narrador informe outro.").addText(
      (text) => text.setPlaceholder("https://…").setValue(plugin.settings.appUrl).onChange(async (value) => {
        plugin.settings.appUrl = value;
        await plugin.saveData(plugin.settings);
      })
    );
    let code = "";
    new import_obsidian.Setting(containerEl).setName("Código de pareamento").setDesc("Gerado no IF Database. Vale por 10 minutos, uma vez só.").addText(
      (text) => text.setPlaceholder("XXXX-XXXX-XXXX-XXXX").onChange((value) => {
        code = value;
      })
    ).addButton(
      (button) => button.setButtonText("Parear").setCta().onClick(async () => {
        button.setDisabled(true);
        new import_obsidian.Notice(await plugin.pair(code));
        this.display();
      })
    );
  }
};
