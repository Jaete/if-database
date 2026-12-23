import type { NextRequest } from 'next/server';
import { APP_DEVICE_COOKIE, parsePassword } from '@/lib/accountVault';
import { readFields, required, vaultJson, vaultRoute } from '@/lib/vaultHttp';
import {
  authoriseDevice,
  groupOf,
  revokeDevice,
} from '@/services/accountVault.service';
import {
  requireProven,
  setAppDevice,
} from '@/services/accountVaultAccess.service';

export async function POST(request: NextRequest) {
  return vaultRoute(request, async () => {
    const forumUserId = await requireProven();
    const password = required(
      parsePassword((await readFields(request)).password)
    );
    const group = await groupOf(forumUserId);
    if (!group) return vaultJson({ error: 'sem_grupo' }, 404);
    const token = await authoriseDevice(group, password, 'app');
    await revokeDevice(request.cookies.get(APP_DEVICE_COOKIE)?.value);
    return setAppDevice(vaultJson({ ok: true }), token);
  });
}
