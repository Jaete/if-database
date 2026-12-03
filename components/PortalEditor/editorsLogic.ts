// Pure rules of the "add editor" field. Whether the user exists in the app is
// only known to the server (answered on submit).

export type EditorProblem = 'empty' | 'owner' | 'duplicate';

export interface IEditorCheck {
  problem: EditorProblem | null;
  /** The name as it will be sent (trimmed). */
  username: string;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function checkEditorName(
  raw: string,
  owners: readonly string[],
  editors: readonly string[]
): IEditorCheck {
  const username = raw.trim();
  if (!username) return { problem: 'empty', username };
  if (owners.some((name) => same(name, username))) {
    return { problem: 'owner', username };
  }
  if (editors.some((name) => same(name, username))) {
    return { problem: 'duplicate', username };
  }
  return { problem: null, username };
}

/** What a failed POST/DELETE /api/portal/editors means for the person. */
export function editorFailureMessage(
  status: number,
  serverMessage: unknown,
  action: 'add' | 'remove'
): string {
  if (status === 403) return 'Só os donos podem mudar a lista de editores.';
  if (
    (status === 400 || status === 404 || status === 409) &&
    typeof serverMessage === 'string' &&
    serverMessage
  ) {
    return serverMessage;
  }
  return action === 'add'
    ? 'Não foi possível adicionar. Confira a conexão e tente de novo.'
    : 'Não foi possível remover. Confira a conexão e tente de novo.';
}
