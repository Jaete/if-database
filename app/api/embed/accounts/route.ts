import type { NextRequest } from 'next/server';
import { parseForumUserId } from '@/lib/accountVault';
import { vaultJson, vaultRoute } from '@/lib/vaultHttp';
import {
  groupEmail,
  groupOf,
  listGroup,
} from '@/services/accountVault.service';
import { requireEmbedSession } from '@/services/accountVaultAccess.service';

export const dynamic = 'force-dynamic';

// The embed session of a group member is enough to list: nothing is decrypted
// without the first party device checked by /contas/trocar.
export async function GET(request: NextRequest) {
  return vaultRoute(request, async () => {
    const session = await requireEmbedSession();
    const group = await groupOf(session.forumUserId);
    if (!group) return vaultJson({ state: 'none' });
    // Nothing is switched before the group confirms an e-mail in /contas.
    if (!(await groupEmail(group))) return vaultJson({ state: 'email' });

    // What is unlocked belongs to the first party device, unknown here.
    const accounts = (await listGroup(group)).map(
      ({ forumUserId, username, avatarUrl }) => ({
        forumUserId,
        username,
        avatarUrl,
      })
    );
    // The forum may already be on another account of the group than the one
    // the embed session was opened with (right after a switch).
    const expect = parseForumUserId(request.nextUrl.searchParams.get('expect'));
    const current = expect ?? session.forumUserId;
    if (!accounts.some((a) => a.forumUserId === current)) {
      return vaultJson({ error: 'outra_conta' }, 409);
    }
    return vaultJson({ state: 'ready', current, accounts });
  });
}
