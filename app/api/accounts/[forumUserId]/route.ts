import type { NextRequest } from 'next/server';
import { parseForumUserId, parsePassword } from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { removeAccount, updatePassword } from '@/services/accountVault.service';
import {
  noticeAddress,
  sendNotice,
} from '@/services/accountVaultEmail.service';
import {
  clearAppDevice,
  requireMember,
} from '@/services/accountVaultAccess.service';

interface IContext {
  params: Promise<{ forumUserId: string }>;
}

export async function PATCH(request: NextRequest, { params }: IContext) {
  return vaultRoute(request, async () => {
    const { device, forumUserId } = await requireMember(request);
    const target = required(parseForumUserId((await params).forumUserId));
    const password = required(
      parsePassword((await readFields(request)).password)
    );
    await updatePassword(device, target, password, forumUserId);
    await sendNotice(device.groupId, 'passwordChanged', request);
    return vaultJson({ ok: true });
  });
}

export async function DELETE(request: NextRequest, { params }: IContext) {
  return vaultRoute(request, async () => {
    const { device } = await requireMember(request);
    const target = required(parseForumUserId((await params).forumUserId));
    const address = await noticeAddress(device.groupId);
    const { groupDeleted } = await removeAccount(
      device.groupId,
      target,
      device.tokenHash
    );
    await sendNotice(device.groupId, 'accountRemoved', request, address);
    const response = vaultJson({ ok: true, groupDeleted });
    return groupDeleted ? clearAppDevice(response) : response;
  });
}
