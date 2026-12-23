import type { NextRequest } from 'next/server';
import { vaultJson, vaultRoute } from '@/lib/vaultHttp';
import { groupOf, removeAccount } from '@/services/accountVault.service';
import {
  noticeAddress,
  sendNotice,
} from '@/services/accountVaultEmail.service';
import {
  appDevice,
  clearAppDevice,
  requireProven,
} from '@/services/accountVaultAccess.service';

// "Recomeçar": the proof alone takes its own account out of its group. Nothing
// about the group is told back.
export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const forumUserId = await requireProven();
    const group = await groupOf(forumUserId);
    if (!group) return vaultJson({ ok: true });
    const device = await appDevice(request);
    const address = await noticeAddress(group);
    await removeAccount(group, forumUserId);
    await sendNotice(group, 'accountRemoved', request, address);
    const response = vaultJson({ ok: true });
    return device?.groupId === group ? clearAppDevice(response) : response;
  });
}
