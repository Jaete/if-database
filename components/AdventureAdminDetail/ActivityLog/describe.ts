import type { IAdventureAdminLog } from '@/lib/adventureAdminClient';

const quoted = (value: unknown) =>
  typeof value === 'string' && value ? `“${value}”` : 'sem título';

const plain = (value: unknown) =>
  typeof value === 'string' && value ? value : 'ninguém';

/** One audit entry as a pt-BR sentence, without the actor. */
export function describeAdventureLog(entry: IAdventureAdminLog): string {
  const player = entry.playerName ?? 'uma ficha que não existe mais';
  switch (entry.action) {
    case 'create':
      return 'criou a aventura';
    case 'reopen':
      return 'reabriu a aventura';
    case 'delete':
      return 'excluiu a aventura';
    case 'addParticipant':
      return `adicionou ${player} ao grupo`;
    case 'removeParticipant':
      return `removeu ${player} do grupo`;
    case 'addWatcher':
    case 'removeWatcher': {
      const name = plain(entry.changes?.[0]?.after);
      return entry.action === 'addWatcher'
        ? `adicionou ${name} como jogador sem ficha`
        : `removeu o jogador sem ficha ${name}`;
    }
    case 'ledgerAdd':
      return 'registrou um lançamento no diário da aventura';
    case 'ledgerEdit':
      return 'editou um lançamento do diário da aventura';
    case 'ledgerDelete':
      return 'removeu um lançamento do diário da aventura';
    case 'finish':
      return 'finalizou a aventura';
    case 'retryXp': {
      const lines = entry.changes ?? [];
      const failed = lines.filter(
        (c) => (c.after as { status?: string } | undefined)?.status === 'failed'
      ).length;
      if (lines.length === 0) return 'pediu o reenvio da XP do grupo';
      return failed
        ? `reenviou a XP do grupo (${lines.length - failed} entregue${lines.length - failed === 1 ? '' : 's'}, ${failed} não entregue${failed === 1 ? '' : 's'})`
        : `reenviou a XP do grupo (${lines.length} entregue${lines.length === 1 ? '' : 's'})`;
    }
    case 'update': {
      const parts = (entry.changes ?? []).flatMap((c) => {
        if (c.field === 'topicTitle') {
          return [
            `alterou o título de ${quoted(c.before)} para ${quoted(c.after)}`,
          ];
        }
        if (c.field === 'narrator') {
          return [
            `trocou o narrador de ${plain(c.before)} para ${plain(c.after)}`,
          ];
        }
        return [];
      });
      return parts.length ? parts.join('; ') : 'alterou a aventura';
    }
    default:
      return 'fez uma alteração';
  }
}
