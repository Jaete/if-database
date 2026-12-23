import type { NextRequest } from 'next/server';
import { parseForumUserId } from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { groupOf, mintSwitch } from '@/services/accountVault.service';
import {
  embedDevice,
  requireEmbedSession,
} from '@/services/accountVaultAccess.service';

export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const session = await requireEmbedSession();
    const device = await embedDevice(request);
    if (!device || (await groupOf(session.forumUserId)) !== device.groupId) {
      return vaultJson({ error: 'dispositivo_nao_autorizado' }, 403);
    }
    const target = required(
      parseForumUserId((await readFields(request)).target)
    );
    const { token, forumUserId, username } = await mintSwitch(
      device.groupId,
      target
    );
    return vaultJson({
      url: `/contas/trocar?t=${token}`,
      para: { forumUserId, username },
    });
  });
}
