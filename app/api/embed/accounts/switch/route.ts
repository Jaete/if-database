import type { NextRequest } from 'next/server';
import { parseForumUserId } from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { groupOf, mintSwitch } from '@/services/accountVault.service';
import { requireEmbedSession } from '@/services/accountVaultAccess.service';

export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const session = await requireEmbedSession();
    const group = await groupOf(session.forumUserId);
    if (!group) return vaultJson({ error: 'outra_conta' }, 409);
    const fields = await readFields(request);
    const target = required(parseForumUserId(fields.target));
    const { token, forumUserId, username } = await mintSwitch(group, target);
    return vaultJson({
      url: `/contas/trocar?t=${token}`,
      para: { forumUserId, username },
    });
  });
}
