import type { NextRequest } from 'next/server';
import {
  APP_DEVICE_COOKIE,
  maskEmail,
  parseCode,
  parsePassword,
  sameForumName,
} from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { getProvenForumUser } from '@/services/auth.service';
import {
  createGroup,
  deleteGroup,
  groupEmail,
  groupOf,
  issueDevice,
  listGroup,
  pendingName,
  revokeDevice,
  setGroupEmail,
} from '@/services/accountVault.service';
import {
  consumeChallenge,
  noticeAddress,
  sendNotice,
} from '@/services/accountVaultEmail.service';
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
      const email = await groupEmail(group);
      return vaultJson({
        email: email ? maskEmail(email) : null,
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

// First account: saves the password of the proven account, with the code sent
// to the e-mail that becomes the group's.
export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const forumUserId = await requireProven();
    const fields = await readFields(request);
    const password = required(parsePassword(fields.password));
    if (await groupOf(forumUserId)) {
      return vaultJson({ error: 'conta_ja_vinculada' }, 409);
    }
    if (fields.code === undefined) {
      return vaultJson({ error: 'email_pendente' }, 403);
    }
    const code = required(parseCode(fields.code));
    // Before the code is spent: the forum may be down.
    const username = await forumNameOf(forumUserId);
    const { email } = await consumeChallenge(
      { purpose: 'signup', subject: `u${forumUserId}` },
      fields.challenge,
      code
    );
    const groupId = await createGroup(forumUserId, username, password);
    await setGroupEmail(groupId, email);
    // A browser holds one group at a time.
    await revokeDevice(request.cookies.get(APP_DEVICE_COOKIE)?.value);
    const response = vaultJson({ ok: true }, 201);
    const token = await issueDevice(groupId, 'app', [forumUserId]);
    await sendNotice(groupId, 'passwordSaved', request, email);
    return setAppDevice(response, token);
  });
}

// Delete everything: every saved password and authorised browser of the group.
export async function DELETE(request: NextRequest) {
  return vaultRoute(request, async () => {
    const { device } = await requireMember(request);
    const address = await noticeAddress(device.groupId);
    await deleteGroup(device.groupId);
    await sendNotice(device.groupId, 'allDeleted', request, address);
    return clearAppDevice(vaultJson({ ok: true }));
  });
}
