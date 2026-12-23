import type { NextRequest } from 'next/server';
import { parseForumUserId, parsePassword } from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import {
  checkAccountPassword,
  groupOf,
  mintSwitch,
  requireEmail,
} from '@/services/accountVault.service';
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
    const fields = await readFields(request);
    const target = required(parseForumUserId(fields.target));
    // A locked account comes with its password, typed once. It is only
    // unlocked when the token is redeemed (see mintSwitch).
    const typed = fields.password !== undefined;
    if (typed) {
      const password = required(parsePassword(fields.password));
      await requireEmail(device.groupId);
      await checkAccountPassword(device.groupId, target, password);
    }
    const { token, forumUserId, username } = await mintSwitch(
      device,
      target,
      typed
    );
    return vaultJson({
      url: `/contas/trocar?t=${token}`,
      para: { forumUserId, username },
    });
  });
}
