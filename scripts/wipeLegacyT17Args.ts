/**
 * Pure argument parser for scripts/wipeLegacyT17Items.ts. No DB, no env,
 * no side effects, so it can be unit-tested directly.
 */

export interface IWipeArgs {
  apply: boolean;
  allowNoTransaction: boolean;
  restoreFile?: string;
  backupDir?: string;
  expectCategories?: number;
  expectItems?: number;
  /** Shops mode: the forum topics to wipe (`--shops t18,t20`). */
  shops?: string[];
  /** Shops mode: `--expect-<topic>-categories|items N` overrides. */
  expectShops?: Record<string, { categories?: number; items?: number }>;
}

export type WipeArgsResult =
  { ok: true; opts: IWipeArgs } | { ok: false; message: string };

const isMissingValue = (raw: string | undefined) =>
  raw === undefined || raw.startsWith('--');

const readPath = (
  argv: string[],
  name: string
): { present: boolean; value?: string } => {
  const i = argv.indexOf(name);
  if (i < 0) return { present: false };
  const raw = argv[i + 1];
  return { present: true, value: isMissingValue(raw) ? undefined : raw };
};

const readInt = (
  argv: string[],
  name: string
): { ok: true; value?: number } | { ok: false; message: string } => {
  const i = argv.indexOf(name);
  if (i < 0) return { ok: true, value: undefined };
  const raw = argv[i + 1];
  if (isMissingValue(raw) || !/^\d+$/.test(raw!)) {
    return { ok: false, message: `${name} precisa de um inteiro.` };
  }
  return { ok: true, value: Number(raw) };
};

const SHOP_RE = /^t\d+$/;

const readShops = (
  argv: string[]
): { ok: true; value?: string[] } | { ok: false; message: string } => {
  const i = argv.indexOf('--shops');
  if (i < 0) return { ok: true };
  const raw = argv[i + 1];
  if (isMissingValue(raw)) {
    return { ok: false, message: '--shops precisa da lista (ex.: t18,t20).' };
  }
  const list = raw!.split(',');
  if (list.some((t) => !SHOP_RE.test(t) || t === 't17')) {
    return {
      ok: false,
      message:
        '--shops aceita só tópicos do fórum como t20 (t17 tem script próprio).',
    };
  }
  if (new Set(list).size !== list.length) {
    return { ok: false, message: '--shops tem loja repetida.' };
  }
  return { ok: true, value: list };
};

const readPerShop = (
  argv: string[],
  shops?: string[]
):
  | { ok: true; value?: NonNullable<IWipeArgs['expectShops']> }
  | { ok: false; message: string } => {
  const out: NonNullable<IWipeArgs['expectShops']> = {};
  for (const arg of argv) {
    const m = /^--expect-(t\d+)-(categories|items)$/.exec(arg);
    if (!m) continue;
    const [, topic, field] = m;
    if (!shops?.includes(topic)) {
      return { ok: false, message: `${arg} só vale com ${topic} em --shops.` };
    }
    const n = readInt(argv, arg);
    if (!n.ok) return n;
    out[topic] = { ...out[topic], [field]: n.value };
  }
  return { ok: true, value: Object.keys(out).length ? out : undefined };
};

export function parseArgs(argv: string[]): WipeArgsResult {
  const restore = readPath(argv, '--restore');
  if (restore.present && restore.value === undefined) {
    return {
      ok: false,
      message: '--restore precisa do caminho do arquivo.',
    };
  }

  const backup = readPath(argv, '--backup-dir');
  if (backup.present && backup.value === undefined) {
    return {
      ok: false,
      message: '--backup-dir precisa do caminho do diretório.',
    };
  }

  const categories = readInt(argv, '--expect-categories');
  if (!categories.ok) return categories;
  const items = readInt(argv, '--expect-items');
  if (!items.ok) return items;

  const shops = readShops(argv);
  if (!shops.ok) return shops;
  const perShop = readPerShop(argv, shops.value);
  if (!perShop.ok) return perShop;

  return {
    ok: true,
    opts: {
      shops: shops.value,
      expectShops: perShop.value,
      apply: argv.includes('--apply'),
      allowNoTransaction: argv.includes('--allow-no-transaction'),
      restoreFile: restore.value,
      backupDir: backup.value,
      expectCategories: categories.value,
      expectItems: items.value,
    },
  };
}
