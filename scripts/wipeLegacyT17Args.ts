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

  return {
    ok: true,
    opts: {
      apply: argv.includes('--apply'),
      allowNoTransaction: argv.includes('--allow-no-transaction'),
      restoreFile: restore.value,
      backupDir: backup.value,
      expectCategories: categories.value,
      expectItems: items.value,
    },
  };
}
