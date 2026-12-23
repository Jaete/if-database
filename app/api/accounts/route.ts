import type { NextRequest } from 'next/server';
import {
  APP_DEVICE_COOKIE,
  parsePassword,
  sameForumName,
} from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { getProvenForumUser } from '@/services/auth.service';
import {
  createGroup,
  deleteGroup,
  groupOf,
  issueDevice,
  listGroup,
  pendingName,
  revokeDevice,
} from '@/services/accountVault.service';
import {
  appDevice,
  clearAppDevice,
  forumNameOf,
  requireMember,
  requireProven,
  setAppDevice,
} from '@/services/accountVaultAccess.service';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return vaultRoute(request, async () => {
    const current = await getProvenForumUser();
    if (!current) return vaultJson({ state: 'unproven' });

    const group = await groupOf(current);
    const device = await appDevice(request);
    const name = device ? await pendingName(device) : null;
    const pending = name ? { username: name } : null;
    if (group && device?.groupId === group) {
      return vaultJson({
        state: 'ready',
        current,
        accounts: await listGroup(group, device.unlocked),
        pending,
      });
    }
    // The screen names the account before saving or restarting. Outside the
    // group, the typed name is only told to the account that has it.
    const currentName = await forumNameOf(current);
    return vaultJson({
      state: group ? 'unauthorised' : 'none',
      current,
      currentName,
      pending: name && sameForumName(name, currentName) ? pending : null,
    });
  });
}

// First account: saves the password of the proven account.
export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const forumUserId = await requireProven();
    const password = required(
      parsePassword((await readFields(request)).password)
    );
    if (await groupOf(forumUserId)) {
      return vaultJson({ error: 'conta_ja_vinculada' }, 409);
    }
    const username = await forumNameOf(forumUserId);
    const groupId = await createGroup(forumUserId, username, password);
    // A browser holds one group at a time.
    await revokeDevice(request.cookies.get(APP_DEVICE_COOKIE)?.value);
    const response = vaultJson({ ok: true }, 201);
    const token = await issueDevice(groupId, 'app', [forumUserId]);
    return setAppDevice(response, token);
  });
}

// Delete everything: every saved password and authorised browser of the group.
export async function DELETE(request: NextRequest) {
  return vaultRoute(request, async () => {
    const { device } = await requireMember(request);
    await deleteGroup(device.groupId);
    return clearAppDevice(vaultJson({ ok: true }));
  });
}
