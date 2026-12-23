import type { NextRequest } from 'next/server';
import { parseForumUserId, parsePassword } from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { removeAccount, updatePassword } from '@/services/accountVault.service';
import {
  clearAppDevice,
  requireMember,
} from '@/services/accountVaultAccess.service';

interface IContext {
  params: Promise<{ forumUserId: string }>;
}

export async function PATCH(request: NextRequest, { params }: IContext) {
  return vaultRoute(request, async () => {
    const { device } = await requireMember(request);
    const target = required(parseForumUserId((await params).forumUserId));
    const password = required(
      parsePassword((await readFields(request)).password)
    );
    await updatePassword(device, target, password);
    return vaultJson({ ok: true });
  });
}

export async function DELETE(request: NextRequest, { params }: IContext) {
  return vaultRoute(request, async () => {
    const { device } = await requireMember(request);
    const target = required(parseForumUserId((await params).forumUserId));
    const { groupDeleted } = await removeAccount(
      device.groupId,
      target,
      device.tokenHash
    );
    const response = vaultJson({ ok: true, groupDeleted });
    return groupDeleted ? clearAppDevice(response) : response;
  });
}
