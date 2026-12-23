import type { NextRequest } from 'next/server';
import {
  EMBED_DEVICE_COOKIE,
  parseForumUserId,
  parsePassword,
} from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import {
  authoriseDevice,
  groupOf,
  listGroup,
  revokeDevice,
} from '@/services/accountVault.service';
import {
  clearEmbedDevice,
  embedDevice,
  requireEmbedSession,
  setEmbedDevice,
} from '@/services/accountVaultAccess.service';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return vaultRoute(request, async () => {
    const session = await requireEmbedSession();
    const group = await groupOf(session.forumUserId);
    if (!group) return vaultJson({ state: 'none' });
    const device = await embedDevice(request);
    if (device?.groupId !== group) {
      return vaultJson({ state: 'unauthorised' });
    }

    const accounts = await listGroup(group, device.unlocked);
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

// Authorises the iframe's partition with the password of a saved account.
export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const session = await requireEmbedSession();
    const password = required(
      parsePassword((await readFields(request)).password)
    );
    const group = await groupOf(session.forumUserId);
    if (!group) return vaultJson({ error: 'sem_grupo' }, 404);
    const token = await authoriseDevice(group, password, 'embed');
    return setEmbedDevice(vaultJson({ ok: true }), token);
  });
}

// Disconnects the iframe's partition; works without an embed session.
export async function DELETE(request: NextRequest) {
  return vaultRoute(request, async () => {
    await revokeDevice(request.cookies.get(EMBED_DEVICE_COOKIE)?.value);
    return clearEmbedDevice(vaultJson({ ok: true }));
  });
}
